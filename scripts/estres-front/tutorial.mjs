/**
 * Estrés y escenarios no previstos del recorrido guiado (v3.10).
 *
 * Uso: node scripts/estres-front/tutorial.mjs <carpeta-temporal>
 * Necesita una cuenta local con el tutorial PENDIENTE (users.tour_seen_at = NULL)
 * y su contraseña en <carpeta>/pw.txt (o CLAVE_ARCHIVO). EMAIL = su correo.
 * La web en modo producción en :3000 y la API en :4000.
 */
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const DIR = process.argv[2];
if (!DIR) throw new Error("Uso: node tutorial.mjs <carpeta-temporal>");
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
const tour = (p) => p.getByRole("dialog").filter({ hasText: /\d+ de 10/ });
const abierto = async (p) => (await tour(p).count()) > 0;

async function escenario(nombre, opts, fn) {
  const ctx = await b.newContext({ ...opts, storageState: state });
  const p = await ctx.newPage();
  const errores = [];
  p.on("pageerror", (e) => errores.push(String(e).slice(0, 140)));
  let ok = false;
  let detalle = "";
  try {
    detalle = (await fn(p, ctx)) ?? "";
    ok = errores.length === 0;
  } catch (e) {
    detalle = String(e).split("\n")[0].slice(0, 200);
  }
  if (errores.length) detalle += ` | errores: ${errores.join("; ")}`;
  resultados.push({ nombre, ok, detalle });
  console.log(`${ok ? "OK " : "MAL"} ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  await ctx.close();
}

async function abrirDesdeMenu(p) {
  await p.getByRole("button", { name: "Menú de la cuenta" }).click();
  await p.getByRole("menuitem", { name: "Ver el tutorial" }).click();
}

// 1) Se abre solo; 50 flechas seguidas no se pasan del último paso; Esc lo cierra y se guarda en la cuenta
await escenario("se abre solo, aguanta 50 flechas y se guarda en la cuenta", DESKTOP, async (p) => {
  const posts = [];
  p.on("request", (q) => q.url().includes("/api/me/tour") && posts.push(q.method()));
  await p.goto(WEB + "/", { waitUntil: "load" });
  await tour(p).waitFor({ timeout: 20_000 });
  for (let i = 0; i < 50; i++) await p.keyboard.press("ArrowRight");
  await p.waitForTimeout(300);
  const paso = await p.locator("#tour-titulo").textContent();
  if (paso !== "Listo para empezar") throw new Error(`tras 50 flechas está en «${paso}»`);
  await p.keyboard.press("Escape");
  await p.waitForTimeout(800);
  if (await abierto(p)) throw new Error("Esc no lo cerró");
  if (posts.length !== 1) throw new Error(`se mandaron ${posts.length} avisos de «visto»`);
  await p.reload({ waitUntil: "load" });
  await p.waitForTimeout(3000);
  if (await abierto(p)) throw new Error("volvió a salir al recargar");
  return "último paso, 1 aviso a la API, no vuelve al recargar";
});

// 2) Otro dispositivo (móvil, sesión nueva): ya no sale solo
await escenario("en otro dispositivo ya no sale solo", MOVIL, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  await p.waitForTimeout(4000);
  if (await abierto(p)) throw new Error("se abrió en el móvil aunque ya se vio en el escritorio");
});

// 3) Abrirlo 10 veces seguidas desde el menú: nunca hay dos tutoriales
await escenario("10 aperturas seguidas desde el menú: un solo tutorial", DESKTOP, async (p) => {
  await p.goto(WEB + "/explorar", { waitUntil: "load" });
  await p.waitForTimeout(1500);
  let max = 0;
  for (let i = 0; i < 10; i++) {
    await abrirDesdeMenu(p);
    await tour(p).waitFor({ timeout: 10_000 });
    max = Math.max(max, await tour(p).count());
    await p.keyboard.press("Escape");
    await p.waitForTimeout(120);
  }
  if (max !== 1) throw new Error(`llegó a haber ${max} tutoriales a la vez`);
});

// 4) Sin conexión la primera vez (el tutorial aún no se ha descargado): aviso, sin romper nada; con conexión, se abre
await escenario("sin conexión: avisa y luego se puede abrir", DESKTOP, async (p, ctx) => {
  await p.goto(WEB + "/explorar", { waitUntil: "load" });
  await p.waitForTimeout(1500);
  await ctx.setOffline(true);
  await abrirDesdeMenu(p);
  await p.getByText("No se pudo abrir").first().waitFor({ timeout: 10_000 });
  if (await abierto(p)) throw new Error("se abrió sin conexión");
  await ctx.setOffline(false);
  await p.waitForTimeout(500);
  await abrirDesdeMenu(p);
  await tour(p).waitFor({ timeout: 10_000 });
  await p.keyboard.press("Escape");
  return "aviso y reintento correcto";
});

// 5) La API falla al guardar «visto»: se cierra y no reaparece encima en bucle
await escenario("si la API falla al guardar, no reaparece en bucle", DESKTOP, async (p) => {
  await p.route("**/api/session", async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    if (json.account) json.account.tourPending = true;
    await route.fulfill({ response: res, json });
  });
  await p.route("**/api/me/tour", (route) => route.fulfill({ status: 500, body: '{"error":{"code":"INTERNAL","message":"Error interno"}}', contentType: "application/json" }));
  await p.goto(WEB + "/", { waitUntil: "load" });
  await tour(p).waitFor({ timeout: 20_000 });
  await p.getByRole("button", { name: "Saltar" }).click();
  await p.waitForTimeout(4000);
  if (await abierto(p)) throw new Error("reapareció tras fallar el guardado");
});

// 6) Cambiar el tamaño de la ventana en mitad del tutorial: el foco sigue al botón correcto
await escenario("cambiar de escritorio a móvil en mitad del tutorial", DESKTOP, async (p) => {
  await p.goto(WEB + "/explorar", { waitUntil: "load" });
  await p.waitForTimeout(1500);
  await abrirDesdeMenu(p);
  await tour(p).waitFor({ timeout: 10_000 });
  for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowRight"); // Publicar
  const medidas = [];
  for (const [w, h] of [[390, 844], [768, 1024], [1280, 860]]) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(400);
    const m = await p.evaluate(() => {
      const anillo = [...document.querySelectorAll("div.ring-2")].pop()?.getBoundingClientRect();
      const visibles = [...document.querySelectorAll('[data-tour="publicar"]')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      const t = visibles[0];
      const card = document.querySelector('[role="dialog"]')?.getBoundingClientRect();
      return {
        sigue: !!anillo && !!t && Math.abs(anillo.left + anillo.width / 2 - (t.left + t.width / 2)) < 4 && Math.abs(anillo.top + anillo.height / 2 - (t.top + t.height / 2)) < 4,
        dentro: !!card && card.left >= 0 && card.right <= innerWidth && card.top >= 0 && card.bottom <= innerHeight,
      };
    });
    medidas.push(`${w}px ${m.sigue ? "sigue" : "NO SIGUE"} ${m.dentro ? "dentro" : "FUERA"}`);
    if (!m.sigue || !m.dentro) throw new Error(medidas.join(", "));
  }
  return medidas.join(", ");
});

// 7) Trampa de foco: 25 tabulaciones (y 25 al revés) nunca salen de la tarjeta
await escenario("el Tab no sale de la tarjeta", DESKTOP, async (p) => {
  await p.goto(WEB + "/explorar", { waitUntil: "load" });
  await p.waitForTimeout(1500);
  await abrirDesdeMenu(p);
  await tour(p).waitFor({ timeout: 10_000 });
  await p.keyboard.press("ArrowRight");
  for (const tecla of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 25; i++) {
      await p.keyboard.press(tecla);
      const dentro = await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
      if (!dentro) throw new Error(`el foco salió con ${tecla} (${i + 1})`);
    }
  }
});

// 8) Navegar atrás con el tutorial abierto: nada se rompe y se puede seguir usando
await escenario("atrás del navegador con el tutorial abierto", MOVIL, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  await p.goto(WEB + "/explorar", { waitUntil: "load" });
  await p.waitForTimeout(1500);
  await abrirDesdeMenu(p);
  await tour(p).waitFor({ timeout: 10_000 });
  await p.goBack({ waitUntil: "load" });
  await p.waitForTimeout(1000);
  if (await abierto(p)) {
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("Escape");
  }
  await p.waitForTimeout(400);
  if (await abierto(p)) throw new Error("no se pudo cerrar");
  await p.getByRole("link", { name: "Explorar" }).first().click();
  await p.waitForURL(/explorar/, { timeout: 10_000 });
});

await b.close();
const mal = resultados.filter((x) => !x.ok);
console.log(`\n${resultados.length - mal.length}/${resultados.length} escenarios correctos`);
process.exitCode = mal.length ? 1 : 0;
