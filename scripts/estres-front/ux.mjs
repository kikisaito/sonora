/**
 * Mejoras de interfaz v3.12 en el navegador: pestaña del perfil al volver,
 * hora en las publicaciones, índice de Ajustes, buscador personalizable,
 * notificaciones, panel de moderación y el paso del Space en el tutorial.
 *
 * Uso: node scripts/estres-front/ux.mjs <carpeta-temporal>
 * Cuenta local en EMAIL (@ en YO) y su contraseña en <carpeta>/pw.txt. Para
 * el panel de moderación: SOLO=moderación, con el rol de staff y el MFA
 * marcados en la BD DESPUÉS de iniciar sesión (con MFA el login pide el
 * segundo factor). Web en :3000, API en :4000.
 */
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const DIR = process.argv[2];
if (!DIR) throw new Error("Uso: node ux.mjs <carpeta-temporal>");
const password = readFileSync(process.env.CLAVE_ARCHIVO ?? `${DIR}/pw.txt`, "utf8").trim();
const EMAIL = process.env.EMAIL ?? "tutorial-local@demo.sonora.test";
const YO = process.env.YO ?? "tutorial_local";
const WEB = process.env.WEB ?? "http://localhost:3000";
const API = process.env.API ?? "http://localhost:4000";
const DESKTOP = { viewport: { width: 1280, height: 860 } };
const MOVIL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

const b = await chromium.launch({ executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const login = await b.newContext(DESKTOP);
const r = await login.request.post(`${API}/api/auth/sign-in/email`, { headers: { origin: WEB, "content-type": "application/json" }, data: { email: EMAIL, password } });
if (!r.ok()) throw new Error(`No se pudo entrar: ${r.status()}`);
const state = await login.storageState();
// Pausa para marcar el staff en la BD tras entrar (ver arriba)
if (process.env.ESPERA_MS) await new Promise((res) => setTimeout(res, Number(process.env.ESPERA_MS)));

const resultados = [];
async function escenario(nombre, opts, fn, { tutorial = false } = {}) {
  // SOLO=texto: ejecuta solo los escenarios cuyo nombre lo contiene
  if (process.env.SOLO && !nombre.includes(process.env.SOLO)) return;
  const ctx = await b.newContext({ ...opts, storageState: state });
  if (!tutorial)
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

// 1) Abrir un post desde «Publicaciones» y volver: sigue en «Publicaciones»
await escenario("al volver de un post, el perfil sigue en la misma pestaña", MOVIL, async (p) => {
  await p.goto(`${WEB}/@${YO}`, { waitUntil: "load" });
  await p.getByRole("tab", { name: "Publicaciones" }).click();
  await p.waitForURL(/pestana=publicaciones/);
  await p.locator("article").first().waitFor({ timeout: 15_000 });
  await p.locator('article a[href^="/p/"]').first().click();
  await p.waitForURL(/\/p\//);
  await p.goBack({ waitUntil: "load" });
  await p.getByRole("tab", { name: "Publicaciones", selected: true }).waitFor({ timeout: 10_000 });
  return p.url().replace(WEB, "");
});

// 2) La fecha de las publicaciones lleva la hora
await escenario("las publicaciones muestran la hora", DESKTOP, async (p) => {
  await p.goto(`${WEB}/@${YO}?pestana=publicaciones`, { waitUntil: "load" });
  const t = await p.locator("article time").first().innerText({ timeout: 15_000 });
  if (!/\d{1,2}:\d{2}|ahora|hace \d+ min/.test(t)) throw new Error(`sin hora: «${t}»`);
  return `«${t}»`;
});

// 3) Índice de Ajustes: un toque lleva a la sección y la marca; el enlace #busqueda abre allí
await escenario("Ajustes: el índice lleva a cada sección (escritorio y móvil)", MOVIL, async (p) => {
  await p.goto(`${WEB}/settings`, { waitUntil: "load" });
  const nav = p.getByRole("navigation", { name: "Secciones de Ajustes" });
  await nav.waitFor({ timeout: 15_000 });
  const n = await nav.getByRole("link").count();
  await nav.getByRole("link", { name: "Sonidos" }).click();
  await p.waitForTimeout(900);
  const top = await p.locator("#sonidos").evaluate((el) => el.getBoundingClientRect().top);
  if (top < 0 || top > 260) throw new Error(`la sección quedó en ${Math.round(top)} px`);
  await p.goto(`${WEB}/settings#busqueda`, { waitUntil: "load" });
  await p.waitForTimeout(2000);
  const top2 = await p.locator("#busqueda").evaluate((el) => el.getBoundingClientRect().top);
  if (top2 < 0 || top2 > 300) throw new Error(`#busqueda quedó en ${Math.round(top2)} px`);
  return `${n} secciones; salta y abre el enlace`;
});

// 4) Buscador: quitar «Personas» y «Artistas» cambia lo que se busca; recordar se puede apagar
await escenario("el buscador obedece lo elegido en Ajustes", DESKTOP, async (p) => {
  await p.goto(`${WEB}/settings#busqueda`, { waitUntil: "load" });
  const sec = p.locator("#busqueda");
  await sec.waitFor({ timeout: 15_000 });
  await sec.getByRole("button", { name: "Personas" }).click();
  await sec.getByRole("button", { name: "Artistas" }).click();
  const urls = [];
  p.on("request", (q) => q.url().includes("/api/search?") && urls.push(q.url()));
  await p.goto(`${WEB}/`, { waitUntil: "load" });
  await p.getByRole("search").locator("input").fill("queen");
  await p.waitForTimeout(1200);
  const ultima = decodeURIComponent(urls.at(-1) ?? "");
  // Dejarlo como estaba
  await p.goto(`${WEB}/settings#busqueda`, { waitUntil: "load" });
  await p.locator("#busqueda").getByRole("button", { name: "Personas" }).click();
  await p.locator("#busqueda").getByRole("button", { name: "Artistas" }).click();
  if (!ultima.includes("types=songs,hashtags")) throw new Error(`se buscó: ${ultima}`);
  return "types=songs,hashtags";
});

// 5) Notificaciones: grupos por fecha y filtros (sin errores en móvil)
await escenario("notificaciones con grupos y filtros", MOVIL, async (p) => {
  await p.goto(`${WEB}/notificaciones`, { waitUntil: "load" });
  await p.getByRole("heading", { name: "Notificaciones" }).waitFor();
  await p.waitForTimeout(2000);
  const grupos = await p.locator("main section h2").allInnerTexts();
  const filtros = await p.getByRole("group", { name: "Filtrar notificaciones" }).getByRole("button").count();
  if (filtros) {
    await p.getByRole("button", { name: "Seguidores" }).click();
    await p.getByRole("button", { name: "Todas" }).click();
  }
  const ancho = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  if (!ancho) throw new Error("la página se desborda de lado");
  return `grupos: ${grupos.join(", ") || "(sin notificaciones)"}; ${filtros} filtros`;
});

// 6) Panel de moderación: pestañas en la dirección y confirmación en vez de prompt()
await escenario("panel de moderación: pestañas y confirmación", MOVIL, async (p) => {
  let prompts = 0;
  p.on("dialog", (d) => {
    prompts++;
    void d.dismiss();
  });
  await p.goto(`${WEB}/staff`, { waitUntil: "load" });
  const tabs = p.getByRole("tablist", { name: "Secciones del panel" });
  await tabs.waitFor({ timeout: 15_000 });
  await tabs.getByRole("tab", { name: /Registro/ }).click();
  await p.waitForURL(/seccion=log/);
  await tabs.getByRole("tab", { name: /Reportes/ }).click();
  await p.waitForURL(/seccion=reports/);
  const descartar = p.getByRole("button", { name: "Descartar" }).first();
  if (await descartar.count()) {
    await descartar.click();
    await p.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
  }
  if (prompts) throw new Error("salió un prompt() del navegador");
  return (await descartar.count()) ? "confirmación propia (cancelada)" : "sin reportes pendientes";
});

// 7) Tutorial: el paso del Space lleva a tu perfil e ilumina la pestaña «Space»
await escenario("tutorial: el paso del Space lleva a tu perfil y enfoca la pestaña", DESKTOP, async (p) => {
  await p.goto(`${WEB}/explorar`, { waitUntil: "load" });
  await p.waitForTimeout(1500);
  await p.getByRole("button", { name: "Menú de la cuenta" }).click();
  await p.getByRole("menuitem", { name: "Ver el tutorial" }).click();
  await p.getByRole("dialog").filter({ hasText: /de 10/ }).waitFor({ timeout: 10_000 });
  for (let i = 0; i < 6; i++) await p.keyboard.press("ArrowRight");
  await p.waitForURL(new RegExp(`/@${YO}`), { timeout: 10_000 });
  await p.waitForTimeout(1500);
  const m = await p.evaluate(() => {
    const anillo = [...document.querySelectorAll("div.ring-2")].pop()?.getBoundingClientRect();
    const t = document.querySelector('[data-tour="space-tab"]')?.getBoundingClientRect();
    return { titulo: document.querySelector("#tour-titulo")?.textContent, sigue: !!anillo && !!t && Math.abs(anillo.left + anillo.width / 2 - (t.left + t.width / 2)) < 4, visible: !!t && t.top > 0 && t.bottom < innerHeight };
  });
  await p.keyboard.press("Escape");
  if (!m.sigue || !m.visible) throw new Error(JSON.stringify(m));
  return `«${m.titulo}» enfocando la pestaña Space`;
}, { tutorial: true });

await b.close();
const mal = resultados.filter((x) => !x.ok);
console.log(`\n${resultados.length - mal.length}/${resultados.length} escenarios correctos`);
process.exitCode = mal.length ? 1 : 0;
