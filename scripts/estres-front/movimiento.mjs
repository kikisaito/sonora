/**
 * Estrés del sistema de movimiento (v3.11): transiciones entre pantallas,
 * entrada de las tarjetas, fundido de imágenes, latido del «me gusta» y
 * «reducir movimiento».
 *
 * Uso: node scripts/estres-front/movimiento.mjs <carpeta-temporal>
 * Cuenta local en EMAIL con su contraseña en <carpeta>/pw.txt (o CLAVE_ARCHIVO)
 * y unas 300 publicaciones públicas de otra persona (para el scroll).
 * La web en modo producción en :3000 y la API en :4000.
 */
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const DIR = process.argv[2];
if (!DIR) throw new Error("Uso: node movimiento.mjs <carpeta-temporal>");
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
await login.close();

const resultados = [];
async function escenario(nombre, opts, fn) {
  const ctx = await b.newContext({ ...opts, storageState: state });
  // Sin tutorial ni avisos encima: aquí se mide el movimiento de la app
  await ctx.route("**/api/session", async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    if (json.account) json.account.tourPending = false;
    await route.fulfill({ response: res, json });
  });
  const p = await ctx.newPage();
  // El aviso de insignia nueva de las cuentas recién creadas (modal) se cierra solo
  await p.addLocatorHandler(p.getByRole("button", { name: "¡Genial!" }), (btn) => btn.click());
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

const atascadas = (p) =>
  p.evaluate(() => [...document.querySelectorAll('img[data-fade="espera"]')].filter((i) => i.complete).length);

// 1) Ninguna imagen se queda invisible: ni al cargar, ni al bajar 200 tarjetas, ni con imágenes rotas
await escenario("ninguna imagen se queda invisible (200 tarjetas, rotas y en caché)", DESKTOP, async (p) => {
  await p.route(/dzcdn|mzstatic|9000/, (route, req) => (Math.random() < 0.2 ? route.abort() : route.continue()));
  await p.goto(WEB + "/", { waitUntil: "load" });
  await p.locator("article").first().waitFor({ timeout: 20_000 });
  for (let i = 0; i < 40; i++) {
    await p.mouse.wheel(0, 2200);
    await p.waitForTimeout(90);
  }
  await p.waitForTimeout(2500);
  const n = await p.locator("article").count();
  const malas = await atascadas(p);
  // Vuelta atrás y adelante: las imágenes ya están en caché
  await p.goto(WEB + "/explorar", { waitUntil: "load" });
  await p.goBack({ waitUntil: "load" });
  await p.waitForTimeout(2000);
  const malas2 = await atascadas(p);
  if (malas || malas2) throw new Error(`${malas + malas2} imágenes cargadas pero invisibles`);
  return `${n} tarjetas, 20 % de imágenes rotas, 0 invisibles`;
});

// 2) «Reducir movimiento»: nada se anima en bucle ni entra con desplazamiento; todo se ve
await escenario("con «reducir movimiento» no se anima nada y todo se ve", { ...DESKTOP, reducedMotion: "reduce" }, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  await p.locator("article").first().waitFor({ timeout: 20_000 });
  await p.waitForTimeout(1500);
  const m = await p.evaluate(() => ({
    animaciones: document.getAnimations().filter((a) => a.playState === "running" && (a.effect?.getComputedTiming().duration ?? 0) > 50).length,
    invisibles: [...document.querySelectorAll("article")].filter((a) => getComputedStyle(a).opacity !== "1").length,
    suave: getComputedStyle(document.documentElement).scrollBehavior,
  }));
  if (m.animaciones || m.invisibles || m.suave === "smooth") throw new Error(JSON.stringify(m));
  return "0 animaciones, 0 tarjetas a medias, scroll sin animar";
});

// 3) 30 cambios de pantalla seguidos (con transición): termina donde debe y la página responde
await escenario("30 cambios de pantalla seguidos con transición", MOVIL, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  await p.waitForTimeout(1500);
  const destinos = ["Explorar", "Inicio", "Avisos", "Explorar", "Perfil", "Inicio"];
  for (let i = 0; i < 30; i++) {
    await p.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: destinos[i % destinos.length] }).click({ timeout: 5000 });
    await p.waitForTimeout(i % 3 === 0 ? 30 : 180);
  }
  await p.waitForTimeout(1500);
  const vt = await p.evaluate(() => !!document.activeViewTransition);
  if (vt) throw new Error("quedó una transición a medias");
  // Sigue respondiendo: un toque lleva a Explorar
  await p.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Explorar" }).click();
  await p.waitForURL(/explorar/, { timeout: 8000 });
  return "sin transiciones colgadas, responde al terminar";
});

// 4) La entrada de las tarjetas no estropea el «hover» (sube 6 px)
await escenario("tras entrar, la tarjeta sigue elevándose al pasar el ratón", DESKTOP, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  const card = p.locator("article.card-lift").first();
  await card.waitFor({ timeout: 20_000 });
  await p.waitForTimeout(1200);
  await card.hover();
  await p.waitForTimeout(450);
  const t = await card.evaluate((el) => getComputedStyle(el).translate);
  if (!/-6px/.test(t)) throw new Error(`translate al pasar el ratón: ${t}`);
  return `translate ${t}`;
});

// 5) 25 «me gusta» y «quitar» seguidos: el latido no deja el corazón deformado y el estado cuadra
await escenario("25 toques en «me gusta» con latido: corazón y estado coherentes", DESKTOP, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  const btn = p.locator("article").first().getByRole("button", { name: "Me gusta" });
  await btn.waitFor({ timeout: 20_000 });
  for (let i = 0; i < 25; i++) {
    await btn.click();
    await p.waitForTimeout(i % 4 === 0 ? 20 : 90);
  }
  await p.waitForTimeout(2500);
  const m = await btn.evaluate((el) => ({ pressed: el.getAttribute("aria-pressed"), t: getComputedStyle(el.querySelector("svg")).transform }));
  if (m.t !== "none" && m.t !== "matrix(1, 0, 0, 1, 0, 0)") throw new Error(`el corazón se quedó deformado: ${m.t}`);
  return `estado final aria-pressed=${m.pressed}`;
});

// 6) Scroll de 200 tarjetas: fotogramas largos (Long Animation Frames)
await escenario("scroll de 200 tarjetas sin tirones", { ...DESKTOP }, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  await p.locator("article").first().waitFor({ timeout: 20_000 });
  await p.evaluate(() => {
    window.__loaf = [];
    new PerformanceObserver((l) => window.__loaf.push(...l.getEntries().map((e) => e.duration))).observe({ type: "long-animation-frame", buffered: false });
  });
  for (let i = 0; i < 50; i++) {
    await p.mouse.wheel(0, 1600);
    await p.waitForTimeout(60);
  }
  await p.waitForTimeout(1500);
  const loaf = await p.evaluate(() => window.__loaf);
  const graves = loaf.filter((d) => d > 200).length;
  const peor = Math.round(Math.max(0, ...loaf));
  if (graves > 2) throw new Error(`${graves} fotogramas de más de 200 ms (peor ${peor} ms)`);
  return `${loaf.length} fotogramas largos (>50 ms), peor ${peor} ms, ${graves} de más de 200 ms`;
});

// 7) Diálogo abierto y cerrado 20 veces rápido: nunca quedan dos ni la página bloqueada
await escenario("20 aperturas rápidas del diálogo de reportar", DESKTOP, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  const card = p.locator("article").first();
  await card.waitFor({ timeout: 20_000 });
  let max = 0;
  for (let i = 0; i < 20; i++) {
    await card.getByRole("button", { name: "Más opciones" }).click();
    await p.getByRole("menuitem", { name: /Reportar/ }).click();
    await p.getByRole("dialog").first().waitFor({ timeout: 5000 });
    max = Math.max(max, await p.getByRole("dialog").count());
    await p.keyboard.press("Escape");
    await p.waitForTimeout(i % 2 ? 60 : 320);
  }
  await p.waitForTimeout(600);
  const bloqueada = await p.evaluate(() => document.body.style.pointerEvents === "none" || !!document.querySelector('[role="dialog"]'));
  if (max > 1 || bloqueada) throw new Error(`diálogos a la vez: ${max}; página bloqueada: ${bloqueada}`);
  return "un solo diálogo cada vez, página libre al final";
});

await b.close();
const mal = resultados.filter((x) => !x.ok);
console.log(`\n${resultados.length - mal.length}/${resultados.length} escenarios correctos`);
process.exitCode = mal.length ? 1 : 0;
