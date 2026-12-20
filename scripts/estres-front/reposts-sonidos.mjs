/**
 * Reposts y sonidos de la interfaz en el navegador (v3.12).
 *
 * Uso: node scripts/estres-front/reposts-sonidos.mjs <carpeta-temporal>
 * Cuenta local en EMAIL (@ en YO) con su contraseña en <carpeta>/pw.txt, una
 * publicación propia (POST_PROPIO, enlace corto) y otra persona con
 * publicaciones públicas (OTRO). Web en producción en :3000 y API en :4000.
 */
import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";

const DIR = process.argv[2];
if (!DIR) throw new Error("Uso: node reposts-sonidos.mjs <carpeta-temporal>");
const password = readFileSync(process.env.CLAVE_ARCHIVO ?? `${DIR}/pw.txt`, "utf8").trim();
const EMAIL = process.env.EMAIL ?? "tutorial-local@demo.sonora.test";
const YO = process.env.YO ?? "tutorial_local";
const OTRO = process.env.OTRO ?? "estres_autor";
const POST_PROPIO = process.env.POST_PROPIO;
const WEB = process.env.WEB ?? "http://localhost:3000";
const API = process.env.API ?? "http://localhost:4000";
const DESKTOP = { viewport: { width: 1280, height: 860 } };
const MOVIL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

const b = await chromium.launch({ executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const login = await b.newContext(DESKTOP);
const r = await login.request.post(`${API}/api/auth/sign-in/email`, { headers: { origin: WEB, "content-type": "application/json" }, data: { email: EMAIL, password } });
if (!r.ok()) throw new Error(`No se pudo entrar: ${r.status()}`);
const state = await login.storageState();

/** Reposts de una cuenta según el servidor. */
const repostsDe = async (u) => (await (await login.request.get(`${API}/api/users/${u}/reposts?limit=50`, { headers: { origin: WEB } })).json()).items;

const resultados = [];
async function escenario(nombre, opts, fn, { sinAudio = false } = {}) {
  const ctx = await b.newContext({ ...opts, storageState: state });
  await ctx.route("**/api/session", async (route) => {
    const res = await route.fetch();
    const json = await res.json();
    if (json.account) json.account.tourPending = false;
    await route.fulfill({ response: res, json });
  });
  // Cuenta cuántas notas se tocan (cada sonido crea uno o varios osciladores)
  await ctx.addInitScript((sinAudio) => {
    window.__notas = 0;
    if (sinAudio) {
      delete window.AudioContext;
      delete window.webkitAudioContext;
      return;
    }
    const orig = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (...a) {
      window.__notas++;
      return orig.apply(this, a);
    };
  }, sinAudio);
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
const notas = (p) => p.evaluate(() => window.__notas);

// 1) Compartir desde el inicio y verlo en la pestaña «Reposts» del perfil
await escenario("compartir desde el inicio y verlo en mi pestaña «Reposts»", DESKTOP, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  const card = p.locator("article").filter({ hasText: /estres-front \d+/ }).filter({ has: p.getByRole("button", { name: /Compartir en tu perfil/ }) }).first();
  await card.waitFor({ timeout: 20_000 });
  const desc = (await card.innerText()).match(/estres-front \d+/)?.[0];
  // Tras pulsar cambia la etiqueta del botón: la tarjeta se busca por su texto
  const misma = p.locator("article").filter({ has: p.getByText(desc, { exact: true }) }).first();
  await misma.getByRole("button", { name: /Compartir en tu perfil/ }).click();
  await p.waitForTimeout(1200);
  const pulsado = await misma.getByRole("button", { name: /Quitar de tus reposts/ }).getAttribute("aria-pressed");
  await p.goto(`${WEB}/@${YO}`, { waitUntil: "load" });
  await p.getByRole("tab", { name: "Reposts" }).click();
  await p.locator("article").first().waitFor({ timeout: 15_000 });
  const textos = await p.locator("article").allInnerTexts();
  if (pulsado !== "true" || !textos.some((t) => desc && t.includes(desc))) throw new Error(`pulsado=${pulsado}; en la pestaña: ${textos.length} tarjetas, sin «${desc}»`);
  return `«${desc}» aparece en la pestaña`;
});

// 2) 15 toques seguidos en «repost»: la pantalla acaba igual que el servidor
await escenario("15 toques seguidos en repost: pantalla y servidor coinciden", MOVIL, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  const primera = p.locator("article").filter({ hasText: /estres-front \d+/ }).filter({ has: p.getByRole("button", { name: /Compartir en tu perfil|Quitar de tus reposts/ }) }).first();
  await primera.waitFor({ timeout: 20_000 });
  const desc = (await primera.innerText()).match(/estres-front \d+/)?.[0];
  const card = p.locator("article").filter({ has: p.getByText(desc, { exact: true }) }).first();
  const btn = card.getByRole("button", { name: /Compartir en tu perfil|Quitar de tus reposts/ });
  for (let i = 0; i < 15; i++) {
    await btn.tap();
    await p.waitForTimeout(i % 3 ? 70 : 15);
  }
  await p.waitForTimeout(2500);
  const pantalla = (await btn.getAttribute("aria-pressed")) === "true";
  const servidor = (await repostsDe(YO)).some((x) => x.description === desc);
  if (pantalla !== servidor) throw new Error(`pantalla=${pantalla} pero servidor=${servidor}`);
  return `«${desc}»: pantalla y servidor = ${pantalla}`;
});

// 3) En lo propio no hay botón de repost
await escenario("mis publicaciones no tienen botón de repost", DESKTOP, async (p) => {
  if (!POST_PROPIO) return "sin POST_PROPIO (omitido)";
  await p.goto(`${WEB}/p/${POST_PROPIO}`, { waitUntil: "load" });
  await p.locator("article").first().waitFor({ timeout: 15_000 });
  const n = await p.locator("article").first().getByRole("button", { name: /Compartir en tu perfil|Quitar de tus reposts/ }).count();
  if (n) throw new Error("hay botón de repost en una publicación propia");
});

// 4) La pestaña de otra persona sin reposts muestra su aviso
await escenario("la pestaña «Reposts» de otra persona vacía avisa", DESKTOP, async (p) => {
  await p.goto(`${WEB}/@${OTRO}`, { waitUntil: "load" });
  await p.getByRole("tab", { name: "Reposts" }).click();
  await p.getByText("Todavía no ha compartido nada.").waitFor({ timeout: 15_000 });
});

// 5) Sonidos: suenan al tocar y al dar me gusta; apagados en Ajustes no suena nada
await escenario("sonidos: suenan al tocar y al dar me gusta; apagados, silencio", DESKTOP, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  const like = p.locator("article").first().getByRole("button", { name: "Me gusta" });
  await like.waitFor({ timeout: 20_000 });
  await p.waitForTimeout(800);
  const n0 = await notas(p);
  await like.click();
  await p.waitForTimeout(300);
  const n1 = await notas(p);
  await p.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Explorar" }).click();
  await p.waitForTimeout(400);
  const n2 = await notas(p);
  if (!(n1 > n0) || !(n2 > n1)) throw new Error(`notas: ${n0} → ${n1} (me gusta) → ${n2} (toque)`);
  // Apagar en Ajustes
  await p.goto(WEB + "/settings", { waitUntil: "load" });
  const sw = p.getByRole("switch", { name: /Sonidos de la interfaz/ });
  await sw.waitFor({ timeout: 15_000 });
  await sw.click();
  await p.goto(WEB + "/", { waitUntil: "load" });
  const like2 = p.locator("article").first().getByRole("button", { name: "Me gusta" });
  await like2.waitFor({ timeout: 20_000 });
  const m0 = await notas(p);
  await like2.click();
  await p.getByRole("navigation", { name: "Secciones" }).getByRole("link", { name: "Explorar" }).click();
  await p.waitForTimeout(500);
  const m1 = await notas(p);
  // Volver a encenderlos para la siguiente vez
  await p.goto(WEB + "/settings", { waitUntil: "load" });
  await p.getByRole("switch", { name: /Sonidos de la interfaz/ }).click();
  if (m1 !== m0) throw new Error(`apagados sonaron ${m1 - m0} notas`);
  return `me gusta ${n1 - n0} notas, toque ${n2 - n1}; apagados 0`;
});

// 6) Sin Web Audio (navegador viejo): todo funciona igual
await escenario("sin Web Audio la app funciona igual", MOVIL, async (p) => {
  await p.goto(WEB + "/", { waitUntil: "load" });
  const like = p.locator("article").first().getByRole("button", { name: "Me gusta" });
  await like.waitFor({ timeout: 20_000 });
  const antes = await like.getAttribute("aria-pressed");
  await like.tap();
  await p.waitForTimeout(800);
  const despues = await like.getAttribute("aria-pressed");
  if (antes === despues) throw new Error("el me gusta no cambió");
  await like.tap(); // lo deja como estaba
}, { sinAudio: true });

await b.close();
const mal = resultados.filter((x) => !x.ok);
console.log(`\n${resultados.length - mal.length}/${resultados.length} escenarios correctos`);
process.exitCode = mal.length ? 1 : 0;
