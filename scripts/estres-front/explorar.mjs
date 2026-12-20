/**
 * Mejoras de Explorar (v3.12) en el navegador: barra que no choca con el
 * reproductor, géneros en píldoras, sin portadas repetidas juntas, relleno con
 * éxitos del proveedor, información al pasar el cursor y al mantener pulsado,
 * onda en lo que suena, posición guardada al volver, imágenes según el zoom,
 * inercia, sin sombras al moverse, teclado y vista de lista.
 *
 * Uso: node scripts/estres-front/explorar.mjs <carpeta-temporal>
 * Cuenta local en EMAIL con su contraseña en <carpeta>/pw.txt, y menos de 60
 * publicaciones públicas (para que se rellene con éxitos). Web :3000, API :4000.
 */
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const DIR = process.argv[2];
if (!DIR) throw new Error("Uso: node explorar.mjs <carpeta-temporal>");
const password = readFileSync(process.env.CLAVE_ARCHIVO ?? `${DIR}/pw.txt`, "utf8").trim();
const EMAIL = process.env.EMAIL ?? "tutorial-local@demo.sonora.test";
const WEB = process.env.WEB ?? "http://localhost:3000";
const API = process.env.API ?? "http://localhost:4000";
const DESKTOP = { viewport: { width: 1280, height: 860 } };
const MOVIL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

const b = await chromium.launch({ executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const login = await b.newContext(DESKTOP);
const r = await login.request.post(`${API}/api/auth/sign-in/email`, { headers: { origin: WEB, "content-type": "application/json" }, data: { email: EMAIL, password } });
if (!r.ok()) throw new Error(`No se pudo entrar: ${r.status()}`);
const state = await login.storageState();

const resultados = [];
async function escenario(nombre, opts, fn) {
  if (process.env.SOLO && !nombre.includes(process.env.SOLO)) return;
  const ctx = await b.newContext({ ...opts, storageState: state });
  await ctx.route("**/api/session", async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    if (json.account) json.account.tourPending = false;
    await route.fulfill({ response: res, json });
  });
  const p = await ctx.newPage();
  await p.addLocatorHandler(p.getByRole("button", { name: "¡Genial!" }), (x) => x.click());
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e).slice(0, 140)));
  let ok = false;
  let detalle = "";
  try {
    detalle = (await fn(p, ctx)) ?? "";
    ok = errores.length === 0;
  } catch (e) {
    detalle = String(e).split("\n")[0].slice(0, 220);
  }
  if (errores.length) detalle += ` | errores: ${errores.join("; ")}`;
  resultados.push({ nombre, ok, detalle });
  console.log(`${ok ? "OK " : "MAL"} ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  await ctx.close();
}

const canvas = (p) => p.getByRole("application");
/** Índice de una ficha entera en zona libre (lejos de las barras de arriba y abajo y del zoom). */
async function fichaLibre(p, soloExitos = false) {
  return p.evaluate((soloExitos) => {
    const els = [...document.querySelectorAll("[data-tile]")];
    return els.findIndex((el) => {
      if (soloExitos && !el.textContent.includes("Éxito en Deezer")) return false;
      const r = el.getBoundingClientRect();
      return r.top > 150 && r.bottom < innerHeight - 220 && r.left > 10 && r.right < innerWidth - 80;
    });
  }, soloExitos);
}
async function abrirExplorar(p) {
  await p.goto(`${WEB}/explorar`, { waitUntil: "load" });
  await p.locator("[data-tile]").first().waitFor({ timeout: 20_000 });
  await p.waitForTimeout(800);
}
const camara = (p) => p.evaluate(() => getComputedStyle(document.querySelector(".explore-canvas > div.will-change-transform")).transform);
async function arrastrar(p, dx, dy, pasos = 12) {
  const box = await canvas(p).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + dx, y + dy, { steps: pasos });
  await p.mouse.up();
}

// 1) La barra de abajo no choca con el reproductor (escritorio y móvil)
for (const [modo, opts] of [["escritorio", DESKTOP], ["móvil", MOVIL]]) {
  await escenario(`la barra no choca con el reproductor (${modo})`, opts, async (p) => {
    await p.goto(`${WEB}/`, { waitUntil: "load" });
    await p.locator("article").first().getByRole("button", { name: /Reproducir/ }).click({ timeout: 20_000 });
    await p.getByRole("region", { name: "Reproductor" }).waitFor({ timeout: 10_000 });
    const nav = modo === "móvil" ? p.getByRole("navigation", { name: "Navegación principal" }) : p.getByRole("navigation", { name: "Secciones" });
    await nav.getByRole("link", { name: "Explorar" }).click();
    await p.locator("[data-tile]").first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(900);
    const barra = await p.locator(".explore-bar > div").boundingBox();
    const player = await p.getByRole("region", { name: "Reproductor" }).boundingBox();
    const hueco = Math.round(player.y - (barra.y + barra.height));
    if (hueco < 4) throw new Error(`se solapan: hueco ${hueco} px`);
    return `hueco de ${hueco} px`;
  });
}

// 2) Géneros en píldoras
await escenario("géneros en píldoras", DESKTOP, async (p) => {
  await abrirExplorar(p);
  const grupo = p.getByRole("group", { name: "Filtrar por género" });
  const n = await grupo.getByRole("button").count();
  await grupo.getByRole("button").nth(2).click();
  await p.waitForURL(/genero=/);
  await grupo.getByRole("button", { name: "Todo" }).click();
  await p.waitForURL((u) => !u.search.includes("genero"));
  return `${n} píldoras`;
});

// 3) Sin la misma portada pegada (arriba/abajo ni al lado)
await escenario("sin la misma portada pegada a sí misma", DESKTOP, async (p) => {
  await abrirExplorar(p);
  const m = await p.evaluate(() => {
    const ts = [...document.querySelectorAll("[data-tile]")].map((el) => ({ src: el.querySelector("img")?.getAttribute("src") ?? "", r: el.getBoundingClientRect() }));
    let vertical = 0;
    let lateral = 0;
    for (const a of ts)
      for (const b of ts) {
        if (a === b || !a.src || a.src !== b.src) continue;
        const mismaCol = Math.abs(a.r.left - b.r.left) < 2;
        // Hasta dos columnas de distancia y con margen vertical
        const contigua = Math.abs(a.r.left - b.r.left) > 2 && Math.abs(a.r.left - b.r.left) < a.r.width * 2.2;
        const cerca = Math.abs(a.r.top - b.r.top) < a.r.height * 1.3;
        if (mismaCol && cerca) vertical++;
        if (contigua && cerca && a.r.left < b.r.left) lateral++;
      }
    return { vertical: vertical / 2, lateral, fichas: ts.length };
  });
  // Con pocas portadas distintas (muchas publicaciones del mismo álbum) no siempre se puede llegar a cero
  if (m.vertical > 0 || m.lateral > 2) throw new Error(JSON.stringify(m));
  return `${m.fichas} fichas: ${m.vertical} repetidas en columna y ${m.lateral} a una o dos columnas`;
});

// 4) Relleno con éxitos: se ven, se abren con atribución y llevan a publicar
await escenario("éxitos del proveedor: se ven, se abren y llevan a publicar", DESKTOP, async (p) => {
  await abrirExplorar(p);
  let i = await fichaLibre(p, true);
  for (let k = 0; k < 8 && i < 0; k++) {
    await arrastrar(p, -400, -250);
    await p.waitForTimeout(700);
    i = await fichaLibre(p, true);
  }
  if (i < 0) throw new Error("no hay éxitos a la vista");
  // Esperar a que termine la inercia del último arrastre y volver a buscarla quieta
  await p.waitForTimeout(2500);
  i = await fichaLibre(p, true);
  if (i < 0) throw new Error("el éxito salió de la vista al frenar");
  const n = await p.locator("[data-tile]").filter({ hasText: "Éxito en Deezer" }).count();
  const box = await p.locator("[data-tile]").nth(i).boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const hoja = p.getByRole("dialog");
  await hoja.getByText("Éxito ahora en Deezer").waitFor({ timeout: 8000 });
  const enlace = await hoja.getByRole("link", { name: /Completa en Deezer/ }).getAttribute("href");
  const publicar = await hoja.getByRole("link", { name: /Publicar esta canción/ }).getAttribute("href");
  if (!/^https:\/\/(www\.)?deezer\.com\//.test(enlace) || !publicar.startsWith("/publish?q=")) throw new Error(`${enlace} ${publicar}`);
  return `${n} éxitos visibles; atribución y «Publicar» correctos`;
});

// 5) Información al pasar el cursor
await escenario("información al pasar el cursor", DESKTOP, async (p) => {
  await abrirExplorar(p);
  const t = p.locator("[data-tile]").nth(await fichaLibre(p));
  await t.hover();
  await p.waitForTimeout(500);
  const o = await t.locator(".explore-info").evaluate((el) => getComputedStyle(el).opacity);
  if (o !== "1") throw new Error(`opacidad ${o}`);
});

// 6) Mantener pulsado en el móvil: se ve la información y no se abre nada
await escenario("mantener pulsado en el móvil muestra la información", MOVIL, async (p, ctx) => {
  await abrirExplorar(p);
  const box = await p.locator("[data-tile]").nth(await fichaLibre(p)).boundingBox();
  const cdp = await ctx.newCDPSession(p);
  const pt = [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt });
  await p.waitForTimeout(700);
  const peek = await p.locator("[data-peek]").count();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await p.waitForTimeout(500);
  const abierto = await p.getByRole("dialog").count();
  if (peek !== 1 || abierto) throw new Error(`peek=${peek} abierto=${abierto}`);
});

// 7) Al volver de otra pantalla, el lienzo está donde lo dejaste (mismo zoom)
await escenario("al volver, el lienzo sigue donde lo dejaste", DESKTOP, async (p) => {
  await abrirExplorar(p);
  await arrastrar(p, -600, -350);
  await p.getByRole("button", { name: "Acercar" }).click();
  await p.waitForTimeout(1200);
  const antes = await camara(p);
  await p.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Inicio" }).click();
  await p.waitForURL(`${WEB}/`);
  await p.goBack({ waitUntil: "load" });
  await p.locator("[data-tile]").first().waitFor({ timeout: 20_000 });
  await p.waitForTimeout(600);
  const despues = await camara(p);
  if (antes !== despues) throw new Error(`${antes} → ${despues}`);
  return "misma posición y zoom";
});

// 8) Imágenes según el zoom: alejado, portadas pequeñas
await escenario("alejado, se piden portadas pequeñas", DESKTOP, async (p) => {
  await abrirExplorar(p);
  for (let i = 0; i < 6; i++) await p.getByRole("button", { name: "Alejar" }).click();
  await arrastrar(p, -900, -600);
  await p.waitForTimeout(2500);
  const srcs = await p.evaluate(() => [...document.querySelectorAll("[data-tile] img")].map((i) => i.currentSrc).filter((s) => /\/\d+x\d+-/.test(s)));
  const grandes = srcs.filter((s) => /\/(500|1000)x/.test(s)).length;
  if (!srcs.length || grandes > srcs.length * 0.2) throw new Error(`${grandes} de ${srcs.length} grandes`);
  return `${srcs.length - grandes} de ${srcs.length} pequeñas`;
});

// 9) Inercia y sin sombras mientras se mueve
await escenario("inercia al soltar y sin sombras mientras se mueve", DESKTOP, async (p) => {
  await abrirExplorar(p);
  const box = await canvas(p).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  for (let i = 1; i <= 6; i++) await p.mouse.move(x - i * 60, y - i * 20);
  const moviendo = await canvas(p).getAttribute("data-moving");
  await p.mouse.up();
  const a = await camara(p);
  await p.waitForTimeout(200);
  const b2 = await camara(p);
  await p.waitForTimeout(3000);
  const quieto = await canvas(p).getAttribute("data-moving");
  if (moviendo === null || a === b2 || quieto !== null) throw new Error(`moviendo=${moviendo} inercia=${a !== b2} quieto=${quieto}`);
  return "sigue deslizándose al soltar; sombras fuera solo al moverse";
});

// 10) Teclado: flechas marcan la ficha del centro y Enter la abre
await escenario("teclado: flechas y Enter", DESKTOP, async (p) => {
  await abrirExplorar(p);
  await canvas(p).focus();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("ArrowDown");
  await p.waitForTimeout(400);
  const marcada = await p.locator("[data-tile].ring-2").count();
  await p.keyboard.press("Enter");
  await p.getByRole("dialog").first().waitFor({ timeout: 8000 });
  if (!marcada) throw new Error("no se marcó la ficha del centro");
});

// 11) Vista de lista accesible y vuelta al lienzo
await escenario("vista de lista y vuelta al lienzo", MOVIL, async (p) => {
  await abrirExplorar(p);
  await p.getByRole("button", { name: "Ver como lista" }).click();
  await p.locator("article").first().waitFor({ timeout: 10_000 });
  const tarjetas = await p.locator("article").count();
  const exitos = await p.getByRole("heading", { name: "Éxitos en Deezer" }).count();
  const ancho = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  await p.getByRole("button", { name: "Ver como lienzo" }).click();
  await p.locator("[data-tile]").first().waitFor({ timeout: 10_000 });
  if (!tarjetas || !ancho) throw new Error(`tarjetas=${tarjetas} ancho=${ancho}`);
  return `${tarjetas} tarjetas${exitos ? " y éxitos" : ""}`;
});

// 12) Modo sonido: la ficha que suena lleva la onda
await escenario("modo sonido: la ficha que suena lleva la onda", DESKTOP, async (p) => {
  await abrirExplorar(p);
  await p.getByRole("button", { name: /Explorar con sonido/ }).click();
  await arrastrar(p, -200, -120);
  await p.locator(".explore-wave").first().waitFor({ timeout: 12_000 });
  await p.getByRole("button", { name: /Sonido activado/ }).click();
});

await b.close();
const mal = resultados.filter((x) => !x.ok);
console.log(`\n${resultados.length - mal.length}/${resultados.length} escenarios correctos`);
process.exitCode = mal.length ? 1 : 0;
