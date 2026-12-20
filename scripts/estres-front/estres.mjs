// Uso: ver scripts/estres-front/LEEME.md. Necesita playwright-core y Chrome instalados,
// la API y la web en marcha en local, y una cuenta local de prueba (contraseña en un
// archivo temporal que se borra al terminar).
// Estrés del front de Sonora: interacciones rápidas, volumen, API caída o lenta,
// contenido hostil, navegación brusca y tamaños extremos. Cada escenario anota
// errores de página (pageerror), errores de consola y su comprobación propia.
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync } from "node:fs";
const S = process.argv[2], password = readFileSync(process.env.CLAVE_ARCHIVO ?? `${S}/pw.txt`, "utf8").trim();
const EMAIL = process.env.EMAIL ?? "carrusel-local@demo.sonora.test";
const WEB = "http://localhost:3000", API = "http://localhost:4000";
const POST_AJENO = process.env.POST_AJENO ?? "L8wkYhh2ee", POST_HOSTIL = process.env.POST_HOSTIL ?? "hKv9h6w31P";
const YO = process.env.YO ?? "prueba_rendimiento", OTRO = process.env.OTRO ?? "prueba_letra";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--enable-precise-memory-info"] });
const login = await b.newContext();
const lr = await login.request.post(`${API}/api/auth/sign-in/email`, { headers: { origin: WEB, "content-type": "application/json" }, data: { email: EMAIL, password } });
if (lr.status() !== 200) throw new Error("login " + lr.status());
const state = await login.storageState();
const results = [];

async function escenario(nombre, fn, opts = {}) {
  const ctx = await b.newContext({ viewport: opts.viewport ?? { width: 390, height: 844 }, isMobile: opts.mobile ?? true, hasTouch: true, colorScheme: "dark", storageState: state });
  const p = await ctx.newPage();
  const pageErrors = [], consoleErrors = [];
  p.on("pageerror", (e) => pageErrors.push(String(e).slice(0, 200)));
  p.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 200)));
  p.on("dialog", (d) => { pageErrors.push("DIÁLOGO INESPERADO: " + d.message()); void d.dismiss(); });
  const t = Date.now();
  let ok = true, detalle = "";
  try {
    const r = await fn(p, ctx);
    if (r && r.ok === false) { ok = false; detalle = r.detalle; } else if (r) detalle = r.detalle ?? "";
  } catch (e) {
    ok = false; detalle = "excepción: " + String(e).slice(0, 300);
  }
  const permitidos = opts.consolePermitidos ?? [];
  const consola = consoleErrors.filter((c) => !permitidos.some((re) => re.test(c)));
  if (pageErrors.length) { ok = false; detalle += ` | errores de página: ${pageErrors.slice(0, 3).join(" ; ")}`; }
  results.push({ nombre, ok, ms: Date.now() - t, detalle, consola: consola.slice(0, 3) });
  console.log(`${ok ? "OK  " : "FALLA"} ${nombre} (${Date.now() - t} ms) ${detalle}${consola.length ? " | consola: " + consola.slice(0, 2).join(" ; ") : ""}`);
  await ctx.close();
}
const cerrarAvisos = async (p) => { for (let i = 0; i < 2; i++) await p.getByRole("button", { name: "¡Genial!" }).click({ timeout: 800 }).catch(() => {}); };
// Antes de medir se recoge la basura: si no, cuenta nodos ya desmontados que el navegador aún no ha liberado (falsa fuga)
const metricas = async (p) => { const c = await p.context().newCDPSession(p); await c.send("HeapProfiler.collectGarbage"); await p.waitForTimeout(300); await c.send("Performance.enable"); const m = Object.fromEntries((await c.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value])); return { heapMB: Math.round(m.JSHeapUsedSize / 1048576), nodos: m.Nodes }; };

// 1. Me gusta pulsado 30 veces muy rápido: el estado final coincide con el servidor
await escenario("30 toques seguidos en «me gusta»", async (p) => {
  await p.goto(`${WEB}/p/${POST_AJENO}`, { waitUntil: "load" }); await cerrarAvisos(p);
  const btn = p.getByRole("button", { name: /me gusta/i }).first();
  await btn.waitFor();
  for (let i = 0; i < 30; i++) await btn.click({ delay: 0, noWaitAfter: true });
  await p.waitForTimeout(3000);
  const ui = await btn.getAttribute("aria-pressed");
  const srv = await (await p.request.get(`${API}/api/posts/${POST_AJENO}`, { headers: { origin: WEB } })).json();
  const liked = srv.viewer?.liked;
  return { ok: String(liked) === ui, detalle: `pantalla aria-pressed=${ui}, servidor liked=${liked}, contador servidor=${srv.stats?.likes}` };
}, { consolePermitidos: [/429/, /Too Many/i] });

// 2. Doble y triple clic en «Publicar»: una sola publicación
await escenario("triple clic en «Publicar»", async (p) => {
  const antes = (await (await p.request.get(`${API}/api/users/${YO}/posts?limit=50`)).json()).items?.length ?? 0;
  await p.goto(`${WEB}/publish`, { waitUntil: "load" }); await cerrarAvisos(p);
  await p.locator("#song-search").fill("daft punk around the world");
  await p.getByRole("button", { name: /elegir/i }).first().click({ timeout: 15000 });
  const pub = p.getByRole("button", { name: /^Publicar$/ }).last();
  await pub.click({ clickCount: 3, delay: 0 });
  await p.waitForURL(/\/p\//, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(1500);
  const despues = (await (await p.request.get(`${API}/api/users/${YO}/posts?limit=50`)).json()).items?.length ?? 0;
  return { ok: despues - antes === 1, detalle: `publicaciones nuevas: ${despues - antes}` };
});

// 3. Scroll infinito largo en «Para ti»: memoria y nodos acotados, sin errores
await escenario("scroll infinito (300 publicaciones)", async (p) => {
  await p.goto(`${WEB}/`, { waitUntil: "load" }); await cerrarAvisos(p);
  await p.locator("article").first().waitFor({ timeout: 20000 });
  const m0 = await metricas(p);
  for (let i = 0; i < 60; i++) { await p.mouse.wheel(0, 2500); await p.waitForTimeout(120); }
  await p.waitForTimeout(1500);
  const n = await p.locator("article").count();
  const m1 = await metricas(p);
  return { ok: n > 40, detalle: `tarjetas cargadas: ${n}; heap ${m0.heapMB}→${m1.heapMB} MB; nodos DOM ${m0.nodos}→${m1.nodos}` };
}, { consolePermitidos: [/429/] });

// 4. Lienzo de Explorar: 300 arrastres y 40 zooms seguidos
await escenario("Explorar: 300 arrastres y 40 zooms", async (p) => {
  await p.goto(`${WEB}/explorar`, { waitUntil: "load" }); await cerrarAvisos(p);
  await p.waitForTimeout(1500);
  const m0 = await metricas(p);
  const W = 390, H = 844;
  for (let i = 0; i < 300; i++) {
    const x = 100 + (i * 37) % 200, y = 200 + (i * 53) % 400;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - 120 + (i % 3) * 40, y - 90, { steps: 3 }); await p.mouse.up();
  }
  for (let i = 0; i < 40; i++) await p.mouse.wheel(0, i % 2 ? 400 : -400);
  await p.waitForTimeout(1000);
  const m1 = await metricas(p);
  const fichas = await p.locator("[data-tile]").count();
  return { ok: fichas > 0 && fichas < 400 && m1.nodos < 20000, detalle: `fichas montadas: ${fichas}; heap ${m0.heapMB}→${m1.heapMB} MB; nodos ${m0.nodos}→${m1.nodos}` };
}, { consolePermitidos: [/429/] });

// 5. API caída: cada pantalla muestra algo y no revienta
await escenario("API caída en 6 pantallas", async (p) => {
  await p.route(/localhost:4000\/api\/(?!auth)/, (r) => r.abort("connectionrefused"));
  const malas = [];
  for (const path of ["/", "/explorar", `/p/${POST_AJENO}`, `/@${OTRO}`, "/notificaciones", "/settings"]) {
    await p.goto(WEB + path, { waitUntil: "load" }); await p.waitForTimeout(2500);
    const texto = (await p.locator("body").innerText()).trim();
    if (texto.length < 20) malas.push(`${path} en blanco`);
  }
  return { ok: malas.length === 0, detalle: malas.join(", ") || "todas muestran contenido o un aviso" };
}, { consolePermitidos: [/Failed to load resource|ERR_CONNECTION_REFUSED|net::/i] });

// 6. API lenta (4 s por respuesta): esqueletos, sin errores
await escenario("API lenta (4 s por respuesta)", async (p) => {
  await p.route(/localhost:4000\/api\/(?!auth)/, async (r) => { await new Promise((res) => setTimeout(res, 4000)); await r.continue(); });
  const t = Date.now();
  await p.goto(`${WEB}/`, { waitUntil: "load" });
  await p.waitForTimeout(1200);
  const esqueleto = await p.locator('[aria-busy="true"], [data-slot="skeleton"], .animate-pulse').count();
  await p.locator("article").first().waitFor({ timeout: 30000 }).catch(() => {});
  return { ok: esqueleto > 0, detalle: `esqueletos mientras espera: ${esqueleto}; contenido a los ${Date.now() - t} ms` };
});

// 7. API que responde 500 o basura: avisos, no pantallas rotas
await escenario("API responde 500 y JSON basura", async (p) => {
  let i = 0;
  await p.route(/localhost:4000\/api\/(feed|users|posts|me\/notifications)/, (r) => (i++ % 2 ? r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"INTERNAL","message":"Error interno"}' }) : r.fulfill({ status: 200, contentType: "application/json", body: "{{{basura" })));
  const malas = [];
  for (const path of ["/", `/p/${POST_AJENO}`, `/@${OTRO}`, "/notificaciones"]) {
    await p.goto(WEB + path, { waitUntil: "load" }); await p.waitForTimeout(2500);
    if ((await p.locator("body").innerText()).trim().length < 20) malas.push(path);
  }
  return { ok: malas.length === 0, detalle: malas.length ? `en blanco: ${malas.join(", ")}` : "todas muestran un aviso" };
}, { consolePermitidos: [/500|Failed to load resource/i] });

// 8. Contenido hostil (XSS) en la descripción y en el nombre
await escenario("contenido hostil no se ejecuta", async (p) => {
  for (const path of [`/p/${POST_HOSTIL}`, `/@${YO}`, "/"]) {
    await p.goto(WEB + path, { waitUntil: "load" }); await cerrarAvisos(p); await p.waitForTimeout(1500);
    await p.mouse.move(100, 300); await p.mouse.move(200, 400);
  }
  const xss = await p.evaluate(() => window.__xss);
  const visible = await p.goto(`${WEB}/p/${POST_HOSTIL}`).then(() => p.waitForTimeout(1500)).then(() => p.locator("text=onerror").count());
  return { ok: xss === undefined, detalle: `window.__xss=${xss}; el texto hostil se muestra como texto: ${visible > 0}` };
});

// 9. Navegación brusca: 40 cambios de pantalla y atrás/adelante sin esperar
await escenario("40 navegaciones bruscas", async (p) => {
  await p.goto(`${WEB}/`, { waitUntil: "load" }); await cerrarAvisos(p);
  const rutas = ["/explorar", `/p/${POST_AJENO}`, `/@${OTRO}`, "/notificaciones", "/settings", "/library", "/search?q=amor", "/"];
  for (let i = 0; i < 40; i++) {
    if (i % 5 === 4) { await p.goBack({ timeout: 2000 }).catch(() => {}); continue; }
    // Enlace interno si lo hay (navegación del router); si no, carga directa sin esperar
    const link = p.locator(`a[href="${rutas[i % rutas.length]}"]`).first();
    if (await link.count()) await link.click({ timeout: 1500, noWaitAfter: true }).catch(() => {});
    else await p.goto(WEB + rutas[i % rutas.length], { waitUntil: "commit" }).catch(() => {});
  }
  await p.waitForTimeout(2500);
  return { detalle: `terminó en ${p.url().replace(WEB, "")}` };
}, { consolePermitidos: [/429|aborted|Failed to load resource|ERR_ABORTED/i] });

// 10. Subir 12 fotos de golpe y quitarlas mientras suben
await escenario("12 fotos de golpe y quitar mientras suben", async (p) => {
  await p.goto(`${WEB}/publish`, { waitUntil: "load" }); await cerrarAvisos(p);
  await p.locator("#song-search").fill("daft punk get lucky");
  await p.getByRole("button", { name: /elegir/i }).first().click({ timeout: 15000 });
  // Fotos de prueba: las de la presentación (FOTOS_DIR si el script se ejecuta desde otra carpeta)
  const dir = process.env.FOTOS_DIR ?? new URL("../../apps/web/public/landing/", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
  const FOTOS = ["explorar.webp", "space-ejemplo-1.webp", "space-tuyo.webp"].map((f) => `${dir.replace(/\/$/, "")}/${f}`);
  const fotos = Array.from({ length: 12 }, (_, i) => FOTOS[i % 3]);
  await p.locator('input[type=file][accept^="image"]').setInputFiles(fotos);
  await p.waitForTimeout(150);
  for (let i = 0; i < 3; i++) await p.getByRole("button", { name: /Quitar el elemento 1/ }).click({ timeout: 2000 }).catch(() => {});
  await p.waitFor?.(0);
  await p.waitForFunction(() => !document.querySelector('[aria-label="Subiendo"]'), null, { timeout: 60000 });
  const n = await p.locator('[aria-label="Orden del carrusel"] li').count();
  return { ok: n <= 8, detalle: `miniaturas finales: ${n} (máximo 8)` };
});

// 11. Tamaños extremos: sin desbordamiento horizontal
for (const [w, h] of [[320, 568], [2560, 1440]]) {
  await escenario(`ventana ${w}×${h} sin desbordar`, async (p) => {
    const malas = [];
    for (const path of ["/", "/explorar", `/p/${POST_AJENO}`, `/@${OTRO}`, "/publish", "/settings", "/notificaciones", "/library", "/search?q=amor"]) {
      await p.goto(WEB + path, { waitUntil: "load" }); await cerrarAvisos(p);
      if (path === "/publish") { await p.locator("#song-search").fill("daft punk around the world"); await p.getByRole("button", { name: /elegir/i }).first().click({ timeout: 15000 }).catch(() => {}); }
      await p.waitForTimeout(1200);
      // En el móvil, si algo es más ancho que la pantalla, el navegador aleja la vista
      // (innerWidth crece) en vez de dar scroll: se compara con el ancho pedido
      const over = await p.evaluate((w) => Math.max(document.documentElement.scrollWidth, window.innerWidth) - w, w);
      if (over > 1) malas.push(`${path} (+${over}px)`);
    }
    return { ok: malas.length === 0, detalle: malas.join(", ") || "ninguna pantalla desborda" };
  }, { viewport: { width: w, height: h }, mobile: w < 700 });
}

// 12. Sin conexión a mitad de uso y vuelta
await escenario("sin conexión y vuelta", async (p, ctx) => {
  await p.goto(`${WEB}/`, { waitUntil: "load" }); await cerrarAvisos(p);
  await p.locator("article").first().waitFor({ timeout: 20000 });
  await ctx.setOffline(true);
  await p.mouse.wheel(0, 6000); await p.waitForTimeout(1500);
  await p.getByRole("button", { name: /me gusta/i }).first().click().catch(() => {});
  await p.waitForTimeout(1500);
  await ctx.setOffline(false);
  await p.mouse.wheel(0, 6000); await p.waitForTimeout(2500);
  return { detalle: `tarjetas tras volver: ${await p.locator("article").count()}` };
}, { consolePermitidos: [/ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load resource|network/i] });

// ── Escenarios nuevos (v3.8) ──

// 13. Reproducir y pausar 40 veces en distintas tarjetas: al final suena una sola
await escenario("40 toques en reproducir y pausar", async (p) => {
  await p.goto(`${WEB}/`, { waitUntil: "load" }); await cerrarAvisos(p);
  await p.locator("article").first().waitFor({ timeout: 20000 });
  const botones = p.locator("article").getByRole("button", { name: /^(Reproducir|Pausar)$/ });
  const n = Math.min(6, await botones.count());
  for (let i = 0; i < 40; i++) await botones.nth(i % n).click({ noWaitAfter: true, timeout: 3000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const sonando = await p.locator("article").getByRole("button", { name: "Pausar" }).count();
  return { ok: sonando <= 1, detalle: `tarjetas sonando al final: ${sonando}` };
}, { consolePermitidos: [/play\(\)|interrupted|AbortError|NotAllowedError|NotSupportedError|429|Failed to load resource/i] });

// 14. Abrir y cerrar el menú y el diálogo de reportar 15 veces (se cargan bajo demanda)
await escenario("15 veces menú y diálogo de reportar", async (p) => {
  await p.goto(`${WEB}/p/${POST_AJENO}`, { waitUntil: "load" }); await cerrarAvisos(p);
  for (let i = 0; i < 15; i++) {
    await p.getByRole("button", { name: "Más opciones" }).first().click();
    await p.getByRole("menuitem", { name: /Reportar/ }).click();
    await p.getByRole("dialog").waitFor({ timeout: 5000 });
    await p.keyboard.press("Escape");
    await p.getByRole("dialog").waitFor({ state: "detached", timeout: 5000 });
    // Ritmo humano: tocar «⋯» en las milésimas en que se cierra el diálogo a veces
    // exige un segundo toque (carrera de Radix entre el diálogo y el menú; documentado)
    await p.waitForTimeout(300);
  }
  return { detalle: "se abrió y cerró 15 veces" };
});

// 15. Sin conexión al abrir un diálogo que aún no se ha descargado: la página no se queda en blanco
await escenario("diálogo bajo demanda sin conexión", async (p, ctx) => {
  await p.goto(`${WEB}/p/${POST_AJENO}`, { waitUntil: "load" }); await cerrarAvisos(p);
  await ctx.setOffline(true);
  await p.getByRole("button", { name: "Más opciones" }).first().click().catch(() => {});
  await p.getByRole("menuitem", { name: /Reportar/ }).click().catch(() => {});
  await p.waitForTimeout(2500);
  const texto = (await p.locator("body").innerText()).trim().length;
  await ctx.setOffline(false);
  await p.waitForTimeout(500);
  await p.keyboard.press("Escape").catch(() => {});
  await p.getByRole("button", { name: "Más opciones" }).first().click().catch(() => {});
  await p.getByRole("menuitem", { name: /Reportar/ }).click().catch(() => {});
  const abre = await p.getByRole("dialog").waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  return { ok: texto > 200 && abre, detalle: `texto en pantalla sin conexión: ${texto} caracteres; al volver la conexión el diálogo abre: ${abre}` };
}, { consolePermitidos: [/ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load|ChunkLoadError|Loading chunk|network/i] });

// 16. Fuga de memoria: 30 vueltas entre pantallas y memoria tras liberar
await escenario("30 navegaciones sin fuga de memoria", async (p) => {
  await p.goto(`${WEB}/`, { waitUntil: "load" }); await cerrarAvisos(p);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send("HeapProfiler.enable");
  const heap = async () => { await cdp.send("HeapProfiler.collectGarbage"); await p.waitForTimeout(300); return (await metricas(p)).heapMB; };
  const rutas = ["/explorar", `/p/${POST_AJENO}`, `/@${OTRO}`, "/notificaciones", "/library", "/"];
  for (let i = 0; i < 6; i++) await p.goto(WEB + rutas[i % rutas.length], { waitUntil: "load" });
  const h0 = await heap();
  for (let i = 0; i < 30; i++) { const l = p.locator(`a[href="${rutas[i % rutas.length]}"]`).first(); if (await l.count()) await l.click({ timeout: 2000 }).catch(() => {}); else await p.goto(WEB + rutas[i % rutas.length]); await p.waitForTimeout(600); }
  const h1 = await heap();
  return { ok: h1 - h0 < 25, detalle: `memoria tras liberar: ${h0} → ${h1} MB` };
}, { consolePermitidos: [/429|aborted|Failed to load resource/i] });

writeFileSync(`${S}/front-estres.json`, JSON.stringify(results, null, 2));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} escenarios correctos`);
await b.close();
