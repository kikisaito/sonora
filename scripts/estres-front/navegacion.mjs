// Uso: ver LEEME.md. Mide cada toque de la barra inferior del móvil (CPU 4× más
// lenta y la latencia de LAT ms, 400 por defecto, parecida a un móvil hasta el
// servidor): cuándo se marca el botón, cuándo sale la barra de progreso, cuándo
// cambia la dirección y cuándo hay contenido. Dos vueltas: la primera visita a
// cada pantalla espera al servidor; la segunda sale de la caché del router.
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const [DIR] = process.argv.slice(2);
const password = readFileSync(process.env.CLAVE_ARCHIVO ?? `${DIR}/pw.txt`, "utf8").trim();
const EMAIL = process.env.EMAIL ?? "perf-local@demo.sonora.test";
const WEB = process.env.WEB ?? "http://localhost:3000";
const API = process.env.API ?? "http://localhost:4000";
const LAT = Number(process.env.LAT ?? 400);

const b = await chromium.launch({ executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const login = await b.newContext();
const r = await login.request.post(`${API}/api/auth/sign-in/email`, { headers: { origin: WEB, "content-type": "application/json" }, data: { email: EMAIL, password } });
if (r.status() !== 200) throw new Error(`login ${r.status()}`);
const state = await login.storageState();
await login.close();

const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: "dark", storageState: state });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: LAT, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 });
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
await p.goto(`${WEB}/`, { waitUntil: "load" });
await p.waitForTimeout(5000);

const nav = p.getByRole("navigation", { name: "Navegación principal" });
for (const vuelta of [1, 2]) {
  for (const name of ["Explorar", "Avisos", "Perfil", "Publicar una canción", "Inicio"]) {
    const link = nav.getByRole("link", { name }).first();
    if (!(await link.count())) {
      console.log("sin enlace", name);
      continue;
    }
    // Observa en cada fotograma el botón activo y la barra de progreso
    await p.evaluate(() => {
      const tok = (window.__tok = (window.__tok ?? 0) + 1);
      window.__nav = {};
      const t0 = performance.now();
      const activos = () => [...document.querySelectorAll('nav[aria-label="Navegación principal"] a')].filter((a) => a.querySelector(".bg-white.text-black")).map((a) => a.getAttribute("href"));
      const antes = activos()[0];
      const loop = () => {
        if (window.__tok !== tok) return;
        const t = Math.round(performance.now() - t0);
        if (window.__nav.barra === undefined && document.querySelector(".nav-progress")) window.__nav.barra = t;
        if (window.__nav.boton === undefined && activos().some((h) => h !== antes)) window.__nav.boton = t;
        if (t < 6000) requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    });
    const t0 = Date.now();
    const before = p.url();
    await link.tap();
    await p.waitForFunction((u) => location.href !== u, before, { timeout: 15000 }).catch(() => {});
    const url = Date.now() - t0;
    await p.waitForFunction(() => !document.querySelector("main .skeleton-shimmer, main .animate-spin") && document.querySelector("main")?.innerText.trim().length > 20, null, { timeout: 15000, polling: 16 }).catch(() => {});
    const contenido = Date.now() - t0;
    const n = await p.evaluate(() => window.__nav);
    console.log(`vuelta ${vuelta} ${name.padEnd(21)} botón ${String(n.boton ?? "-").padStart(4)} ms  barra ${String(n.barra ?? "-").padStart(4)} ms  dirección ${String(url).padStart(5)} ms  contenido ${String(contenido).padStart(5)} ms`);
    await p.waitForTimeout(1500);
  }
}
await b.close();
