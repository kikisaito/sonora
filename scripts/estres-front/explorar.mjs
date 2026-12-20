/**
 * Mejoras de Explorar (v3.12) en el navegador: barra que no choca con el
 * reproductor, filtros (género y color) en un botón flotante que se arrastra y se
 * personaliza, sin portadas repetidas juntas, relleno con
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

// 2) Filtros en un botón flotante pequeño (género y color)
await escenario("filtros en un botón pequeño: género y color", DESKTOP, async (p) => {
  await abrirExplorar(p);
  const boton = p.getByRole("button", { name: /^Filtros de Explorar/ });
  const caja = await boton.boundingBox();
  if (caja.width > 48 || caja.height > 48) throw new Error(`el botón mide ${caja.width}×${caja.height}`);
  if (await p.getByRole("group", { name: "Filtrar por género" }).count()) throw new Error("sigue la barra de géneros");
  await boton.click();
  const panel = p.getByRole("dialog", { name: "Filtros de Explorar" });
  await panel.waitFor();
  const generos = await panel.getByRole("group", { name: "Género" }).getByRole("button").count();
  await panel.getByRole("group", { name: "Género" }).getByRole("button").nth(1).click();
  await p.waitForURL(/genero=/);
  await panel.getByRole("button", { name: "Rojo" }).click();
  await p.waitForURL(/color=rojo/);
  if (!/genero=/.test(p.url())) throw new Error("el color quitó el género");
  const etiqueta = await boton.getAttribute("aria-label");
  if (!/Rojo/.test(etiqueta)) throw new Error(`etiqueta sin el filtro: ${etiqueta}`);
  await panel.getByRole("button", { name: "Quitar filtros" }).click();
  await p.waitForURL((u) => !u.search.includes("genero") && !u.search.includes("color"));
  await p.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  return `${Math.round(caja.width)} px, ${generos} géneros en el panel`;
});

// 2b) Filtrar por color trae portadas de ese color (necesita post_colors calculados)
await escenario("filtrar por color", DESKTOP, async (p) => {
  const todos = await (await p.request.get(`${API}/api/feed/explore?limit=50`, { headers: { origin: WEB } })).json();
  const resumen = [];
  for (const c of ["e5383b", "3a86ff", "000000", "ffffff"]) {
    const r = await p.request.get(`${API}/api/feed/explore?limit=50&color=${c}`, { headers: { origin: WEB } });
    if (!r.ok()) throw new Error(`color ${c}: ${r.status()}`);
    resumen.push(`${c}: ${(await r.json()).items.length}`);
  }
  const malo = await p.request.get(`${API}/api/feed/explore?color=zzz`, { headers: { origin: WEB } });
  if (malo.status() !== 422) throw new Error(`color inválido respondió ${malo.status()}`);
  await p.goto(`${WEB}/explorar?color=negro`, { waitUntil: "load" });
  await p.locator("[data-tile], :text('Todavía no hay portadas')").first().waitFor({ timeout: 20_000 });
  return `de ${todos.items.length}: ${resumen.join(", ")}`;
});

// 2c) El botón se arrastra y se queda donde lo dejas; un toque sin mover lo abre
await escenario("arrastrar el botón y se recuerda", DESKTOP, async (p) => {
  await abrirExplorar(p);
  const boton = p.getByRole("button", { name: /^Filtros de Explorar/ });
  const a = await boton.boundingBox();
  await p.mouse.move(a.x + 22, a.y + 22);
  await p.mouse.down();
  await p.mouse.move(a.x + 422, a.y + 222, { steps: 10 });
  await p.mouse.up();
  await p.waitForTimeout(300);
  if (await p.getByRole("dialog", { name: "Filtros de Explorar" }).count()) throw new Error("arrastrar abrió el panel");
  await p.reload({ waitUntil: "load" });
  await p.locator("[data-tile]").first().waitFor({ timeout: 20_000 });
  await p.waitForTimeout(500);
  const b2 = await boton.boundingBox();
  if (Math.abs(b2.x - (a.x + 400)) > 6 || Math.abs(b2.y - (a.y + 200)) > 6) throw new Error(`no se recordó: ${Math.round(b2.x)},${Math.round(b2.y)}`);
  await boton.click();
  await p.getByRole("dialog", { name: "Filtros de Explorar" }).waitFor();
  return `movido a ${Math.round(b2.x)},${Math.round(b2.y)} y recordado al recargar`;
});

// 2d) Ajustes: opacidad, color e icono
await escenario("ajustes del botón (opacidad, color, insignia)", DESKTOP, async (p) => {
  await p.goto(`${WEB}/settings#explorar`, { waitUntil: "load" });
  const sec = p.locator("section#explorar");
  await sec.waitFor({ timeout: 20_000 });
  await sec.locator("input[type=range]").fill("50");
  await sec.getByRole("button", { name: "Color #ff7a59" }).click();
  const chapas = await sec.getByRole("group", { name: "Icono del botón" }).getByRole("button").count();
  if (chapas > 1) await sec.getByRole("group", { name: "Icono del botón" }).getByRole("button").nth(1).click();
  await abrirExplorar(p);
  const boton = p.getByRole("button", { name: /^Filtros de Explorar/ });
  await p.mouse.move(5, 500);
  await p.waitForTimeout(400);
  const st = await boton.evaluate((el) => ({ op: getComputedStyle(el).opacity, bg: getComputedStyle(el.firstElementChild).backgroundColor, img: !!el.querySelector("img") }));
  if (Math.abs(Number(st.op) - 0.5) > 0.02) throw new Error(`opacidad ${st.op}`);
  if (st.bg !== "rgb(255, 122, 89)") throw new Error(`color ${st.bg}`);
  if (chapas > 1 && !st.img) throw new Error("no se ve la chapa");
  await p.goto(`${WEB}/settings#explorar`, { waitUntil: "load" });
  await sec.getByRole("button", { name: "Restablecer" }).click();
  return `opacidad ${st.op}, ${st.bg}, ${chapas - 1} insignias disponibles`;
});

// 2e) En el móvil el botón es pequeño y el panel cabe
await escenario("móvil: botón pequeño y panel que cabe", MOVIL, async (p) => {
  await abrirExplorar(p);
  const boton = p.getByRole("button", { name: /^Filtros de Explorar/ });
  await boton.tap();
  const panel = p.getByRole("dialog", { name: "Filtros de Explorar" });
  await panel.waitFor();
  await p.waitForTimeout(600); // que termine de subir
  const c = await panel.boundingBox();
  if (c.x < 0 || c.x + c.width > 390.5 || c.y + c.height > 844.5) throw new Error(`no cabe: ${JSON.stringify(c)}`);
  // Es una hoja que sube desde abajo, por encima de la barra de navegación
  const encima = await p.evaluate(() => document.elementFromPoint(195, 830)?.closest("[role=dialog]")?.getAttribute("aria-label"));
  if (encima !== "Filtros de Explorar") throw new Error("la barra de navegación tapa el panel");
  // Los colores llevan su nombre y las acciones se ven sin desplazarse
  await panel.getByRole("button", { name: "Turquesa", exact: true }).waitFor();
  const ver = await panel.getByRole("button", { name: "Ver portadas" }).boundingBox();
  if (ver.y + ver.height > 844) throw new Error("«Ver portadas» queda fuera");
  // Tocar fuera (arriba) lo cierra
  await p.touchscreen.tap(195, 40);
  await panel.waitFor({ state: "detached" });
  return `hoja de ${Math.round(c.width)}×${Math.round(c.height)} sobre la barra`;
});

// 2f) Estrés: 40 cambios de filtro seguidos sin esperar; gana el último y nada se rompe
await escenario("40 cambios de filtro seguidos", DESKTOP, async (p) => {
  await abrirExplorar(p);
  await p.getByRole("button", { name: /^Filtros de Explorar/ }).click();
  const panel = p.getByRole("dialog", { name: "Filtros de Explorar" });
  const nombres = ["Rojo", "Azul", "Verde", "Negro", "Blanco", "Morado", "Rosa", "Amarillo"];
  for (let i = 0; i < 40; i++) await panel.getByRole("button", { name: nombres[i % nombres.length], exact: true }).click({ delay: 0 });
  await p.waitForTimeout(2500);
  const ultimo = nombres[39 % nombres.length].toLowerCase();
  const url = new URL(p.url());
  if (url.searchParams.get("color") !== ultimo) throw new Error(`URL final ${url.search}`);
  const fichas = await p.locator("[data-tile]").count();
  const vacio = await p.getByText("Todavía no hay portadas").count();
  if (!fichas && !vacio) throw new Error("ni fichas ni mensaje");
  return `color final ${ultimo}, ${fichas} fichas`;
});

// 2g) Preferencias manipuladas en el almacenamiento: la página carga igual
await escenario("preferencias del botón manipuladas", DESKTOP, async (p) => {
  await p.addInitScript(() => {
    localStorage.setItem("sonora:explorar:boton", JSON.stringify({ opacity: -5, color: "red;background:url(//evil)", badge: "../../x", pos: { x: 1e9, y: -1e9 } }));
  });
  await abrirExplorar(p);
  const boton = p.getByRole("button", { name: /^Filtros de Explorar/ });
  const c = await boton.boundingBox();
  const st = await boton.evaluate((el) => ({ op: el.style.opacity, img: !!el.querySelector("img") }));
  if (c.x < 0 || c.y < 0 || c.x + c.width > 1280 || c.y + c.height > 860) throw new Error(`fuera de la pantalla: ${JSON.stringify(c)}`);
  if (st.img) throw new Error("usó la chapa manipulada");
  if (Number(st.op) < 0.35) throw new Error(`opacidad ${st.op}`);
  return `en ${Math.round(c.x)},${Math.round(c.y)}, opacidad ${st.op}`;
});

// 2h) La ventana se encoge con el botón en la esquina: no se sale
await escenario("ventana más pequeña: el botón no se sale", DESKTOP, async (p) => {
  await p.addInitScript(() => localStorage.setItem("sonora:explorar:boton", JSON.stringify({ opacity: 1, color: null, badge: null, pos: { x: 0.99, y: 0.99 } })));
  await abrirExplorar(p);
  await p.setViewportSize({ width: 390, height: 600 });
  await p.waitForTimeout(600);
  const c = await p.getByRole("button", { name: /^Filtros de Explorar/ }).boundingBox();
  if (c.x + c.width > 390 || c.y + c.height > 600) throw new Error(`se sale: ${JSON.stringify(c)}`);
  return `en ${Math.round(c.x)},${Math.round(c.y)} de 390×600`;
});

// 2i) Una chapa que ya no existe: vuelve al logo
await escenario("chapa que no existe: se ve el logo", DESKTOP, async (p) => {
  await p.addInitScript(() => localStorage.setItem("sonora:explorar:boton", JSON.stringify({ opacity: 1, color: null, badge: "chapa-que-no-existe", pos: null })));
  await abrirExplorar(p);
  await p.waitForTimeout(800);
  const st = await p.getByRole("button", { name: /^Filtros de Explorar/ }).evaluate((el) => ({ img: !!el.querySelector("img"), svg: !!el.querySelector("svg") }));
  if (st.img || !st.svg) throw new Error(JSON.stringify(st));
});

// 2j) Solo teclado: Tab llega al botón, Enter abre, Escape cierra y devuelve el foco
await escenario("filtros solo con teclado", DESKTOP, async (p) => {
  await abrirExplorar(p);
  const boton = p.getByRole("button", { name: /^Filtros de Explorar/ });
  await boton.focus();
  await p.keyboard.press("Enter");
  const panel = p.getByRole("dialog", { name: "Filtros de Explorar" });
  await panel.waitFor();
  await p.keyboard.press("Tab");
  await p.keyboard.press("Escape");
  await panel.waitFor({ state: "detached" });
  const foco = await p.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "");
  if (!foco.startsWith("Filtros de Explorar")) throw new Error(`el foco quedó en «${foco}»`);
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
  const enlace = await hoja.getByRole("link", { name: /Escúchala completa/ }).getAttribute("href");
  const publicar = await hoja.getByRole("link", { name: /^Publicar$/ }).getAttribute("href");
  if (!/^https:\/\/(www\.)?deezer\.com\//.test(enlace) || !publicar.startsWith("/publish?q=")) throw new Error(`${enlace} ${publicar}`);
  // Y se puede escuchar: la vista previa se pide al abrir la ficha
  const escuchar = hoja.getByRole("button", { name: "Escuchar", exact: true }).last();
  await escuchar.click();
  await hoja.getByRole("button", { name: "Pausar", exact: true }).last().waitFor({ timeout: 10_000 });
  const suena = await hoja.locator("audio").evaluate((a) => !a.paused && a.src.startsWith("https://"));
  if (!suena) throw new Error("no suena");
  await p.keyboard.press("Escape");
  await hoja.waitFor({ state: "detached" });
  return `${n} éxitos visibles; suenan, con atribución y «Publicar»`;
});

// 4b) Móvil: al abrir una ficha, «Escuchar» siempre se ve (antes la barra de navegación lo tapaba)
await escenario("móvil: «Escuchar» siempre a la vista en la ficha", { viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }, async (p) => {
  await abrirExplorar(p);
  const vistos = [];
  for (let k = 0; k < 4; k++) {
    // Una ficha (publicación o éxito, alternando) con el centro en zona libre
    const i = await p.evaluate((exito) => {
      const els = [...document.querySelectorAll("[data-tile]")];
      return els.findIndex((el) => {
        if (exito !== el.textContent.includes("Éxito en Deezer")) return false;
        const r = el.getBoundingClientRect();
        const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
        return x > 40 && x < innerWidth - 90 && y > 160 && y < innerHeight - 200;
      });
    }, k % 2 === 1);
    if (i < 0) {
      await arrastrar(p, -150, -200);
      await p.waitForTimeout(1800);
      continue;
    }
    const box = await p.locator("[data-tile]").nth(i).boundingBox();
    await p.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    const hoja = p.getByRole("dialog");
    await hoja.waitFor({ timeout: 8000 });
    await p.waitForTimeout(500);
    const btn = hoja.getByRole("button", { name: /^(Escuchar|Pausar)$/ }).last();
    const b = await btn.boundingBox();
    if (!b || b.y + b.height > 667) throw new Error(`«Escuchar» fuera de la pantalla: ${JSON.stringify(b)}`);
    const arriba = await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest("button")?.textContent ?? "", [b.x + b.width / 2, b.y + b.height / 2]);
    if (!/Escuchar|Pausar/.test(arriba)) throw new Error(`algo tapa «Escuchar»: ${arriba}`);
    vistos.push(Math.round(b.y + b.height));
    await hoja.getByRole("button", { name: "Cerrar" }).tap();
    await hoja.waitFor({ state: "detached" });
  }
  if (!vistos.length) throw new Error("no se pudo abrir ninguna ficha");
  return `${vistos.length} fichas, «Escuchar» acaba en y=${vistos.join(", ")} de 667`;
});

// 4c) Chips de lo filtrado: se ven arriba y se quitan con un toque; el aviso de la primera vez sale una vez
await escenario("chips de filtros y aviso de la primera vez", MOVIL, async (p) => {
  // Como si fuera la primera vez (solo en la primera carga; la recarga del final debe recordarlo)
  await p.addInitScript(() => {
    if (window.sessionStorage.getItem("prueba-pista")) return;
    window.sessionStorage.setItem("prueba-pista", "1");
    window.localStorage.removeItem("sonora:explorar:pista");
  });
  await abrirExplorar(p);
  const aviso = p.getByRole("note").filter({ hasText: "filtrar por color o género" });
  await aviso.waitFor({ timeout: 6000 });
  await p.getByRole("button", { name: /^Filtros de Explorar/ }).tap();
  await aviso.waitFor({ state: "detached" });
  const panel = p.getByRole("dialog", { name: "Filtros de Explorar" });
  await panel.getByRole("button", { name: "Azul", exact: true }).tap();
  await panel.getByRole("group", { name: "Género" }).getByRole("button").nth(1).tap();
  await panel.getByRole("button", { name: "Ver portadas" }).tap();
  await p.waitForURL(/color=azul/);
  const chips = p.getByRole("group", { name: "Filtros activos" });
  await chips.getByRole("button", { name: "Quitar el color Azul" }).tap();
  await p.waitForURL((u) => !u.search.includes("color="));
  if (!/genero=/.test(p.url())) throw new Error("quitar el color también quitó el género");
  await chips.getByRole("button", { name: /^Quitar el género/ }).tap();
  await p.waitForURL((u) => !u.search.includes("genero="));
  await p.reload();
  await p.waitForTimeout(3500);
  if (await aviso.count()) throw new Error("el aviso volvió a salir");
  return "color y género quitados por separado; el aviso no vuelve";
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
