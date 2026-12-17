// Uso: ver scripts/estres-front/LEEME.md. Necesita playwright-core y Chrome instalados,
// la API y la web en marcha en local, y una cuenta local de prueba (contraseña en un
// archivo temporal que se borra al terminar).
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync } from "node:fs";
const [S, etiqueta] = process.argv.slice(2);
const password = readFileSync(process.env.CLAVE_ARCHIVO ?? `${S}/pw.txt`, "utf8").trim();
const EMAIL = process.env.EMAIL ?? "carrusel-local@demo.sonora.test";
const WEB = "http://localhost:3000", API = "http://localhost:4000";
const PAGES = [
  ["bienvenida", "/bienvenida", false],
  ["login", "/login", false],
  ["inicio", "/", true],
  ["explorar", "/explorar", true],
  ["post", `/p/${process.env.POST_AJENO ?? "L8wkYhh2ee"}`, true],
  ["perfil", `/@${process.env.OTRO ?? "prueba_letra"}`, true],
  ["publicar", "/publish", true],
  ["ajustes", "/settings", true],
];
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
// Una sola sesión para todas las cargas (iniciar sesión en cada una choca con el límite por IP)
const login = await b.newContext();
const lr = await login.request.post(`${API}/api/auth/sign-in/email`, { headers: { origin: WEB, "content-type": "application/json" }, data: { email: EMAIL, password } });
if (lr.status() !== 200) throw new Error("login " + lr.status());
const state = await login.storageState();
await login.close();
async function ctxFor(auth) {
  return b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "dark", ...(auth ? { storageState: state } : {}) });
}
async function medir(path, auth) {
  const ctx = await ctxFor(auth);
  await ctx.addInitScript(() => {
    window.__m = { lcp: 0, tbt: 0, cls: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.tbt += Math.max(0, e.duration - 50); }).observe({ type: "longtask", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  let js = 0, img = 0, total = 0, reqs = 0;
  cdp.on("Network.loadingFinished", (e) => { total += e.encodedDataLength; reqs++; const t = types.get(e.requestId); if (t === "Script") js += e.encodedDataLength; if (t === "Image") img += e.encodedDataLength; });
  const types = new Map(); cdp.on("Network.responseReceived", (e) => types.set(e.requestId, e.type));
  const t0 = Date.now();
  await p.goto(WEB + path, { waitUntil: "load", timeout: 60000 }).catch(() => {});
  const idle = Date.now() - t0;
  const finalUrl = p.url();
  await p.waitForTimeout(3000);
  const m = await p.evaluate(() => ({ ...window.__m, fcp: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0, dom: performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd ?? 0 }));
  await ctx.close();
  if (!finalUrl.startsWith(WEB + path.replace(/^\/@/, "/@"))) console.log("  aviso: terminó en", finalUrl);
  return { fcp: m.fcp, lcp: m.lcp, tbt: m.tbt, cls: m.cls, load: idle, jsKB: js / 1024, imgKB: img / 1024, totalKB: total / 1024, reqs };
}
// Calentar (la API de desarrollo compila en la primera petición)
for (const [, path, auth] of PAGES) { const c = await ctxFor(auth); const p = await c.newPage(); await p.goto(WEB + path, { waitUntil: "load", timeout: 120000 }).catch(() => {}); await p.waitForTimeout(2000); await c.close(); }
const med = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
const out = {};
for (const [name, path, auth] of PAGES) {
  const runs = [];
  for (let i = 0; i < 5; i++) runs.push(await medir(path, auth));
  out[name] = Object.fromEntries(Object.keys(runs[0]).map((k) => [k, Math.round(med(runs.map((r) => r[k])) * (k === "cls" ? 1000 : 1)) / (k === "cls" ? 1000 : 1)]));
  console.log(name.padEnd(11), JSON.stringify(out[name]));
}
writeFileSync(`${S}/medidas-${etiqueta}.json`, JSON.stringify(out, null, 2));
await b.close();
