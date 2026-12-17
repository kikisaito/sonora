// Uso: ver scripts/estres-front/LEEME.md (necesita playwright-core y Chrome, la API y la web
// en local, y unas 100 publicaciones visibles en «Para ti» para la cuenta de prueba).
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync } from "node:fs";
const [S, etiqueta] = process.argv.slice(2);
const password = readFileSync(process.env.CLAVE_ARCHIVO ?? `${S}/pw.txt`, "utf8").trim();
const EMAIL = process.env.EMAIL ?? "carrusel-local@demo.sonora.test";
const WEB = "http://localhost:3000", API = "http://localhost:4000";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const login = await b.newContext();
await login.request.post(`${API}/api/auth/sign-in/email`, { headers: { origin: WEB, "content-type": "application/json" }, data: { email: EMAIL, password } });
const state = await login.storageState();
const runs = [];
for (let r = 0; r < 3; r++) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "dark", storageState: state });
  await ctx.addInitScript(() => {
    window.__ev = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__ev.push({ n: e.name, d: e.duration }); }).observe({ type: "event", buffered: true, durationThreshold: 16 });
  });
  const p = await ctx.newPage();
  await p.goto(`${WEB}/`, { waitUntil: "load" });
  for (let i = 0; i < 2; i++) await p.getByRole("button", { name: "¡Genial!" }).click({ timeout: 800 }).catch(() => {});
  await p.locator("article").first().waitFor({ timeout: 30000 });
  for (let i = 0; i < 25; i++) { await p.mouse.wheel(0, 2500); await p.waitForTimeout(150); }
  await p.waitForTimeout(1500);
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(800);
  const tarjetas = await p.locator("article").count();
  const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const medir = async (nombre, accion) => {
    await p.evaluate(() => (window.__ev = []));
    await accion(); await p.waitForTimeout(1200);
    const ev = await p.evaluate(() => window.__ev);
    return [nombre, Math.round(Math.max(0, ...ev.map((e) => e.d)))];
  };
  const res = Object.fromEntries([
    await medir("reproducir", () => p.getByRole("button", { name: /Reproducir/ }).first().click()),
    await medir("pausar", () => p.getByRole("button", { name: /Pausar/ }).first().click()),
    await medir("me gusta", () => p.getByRole("button", { name: "Me gusta" }).first().click()),
    await medir("menú", () => p.getByRole("button", { name: /Más opciones|Opciones/ }).first().click().then(() => p.keyboard.press("Escape"))),
    await medir("pestaña", () => p.getByRole("tab", { name: "Siguiendo" }).click()),
  ]);
  res.tarjetas = tarjetas;
  runs.push(res); console.log(JSON.stringify(res));
  await ctx.close();
}
const med = (k) => runs.map((r) => r[k]).sort((a, b) => a - b)[1];
const out = Object.fromEntries(Object.keys(runs[0]).map((k) => [k, med(k)]));
console.log(etiqueta, JSON.stringify(out));
writeFileSync(`${S}/inp-${etiqueta}.json`, JSON.stringify(out, null, 2));
await b.close();
