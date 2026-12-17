/**
 * Barrido HTTP (v3.6): TODAS las rutas de la API, con todos sus métodos,
 * reciben entradas no previstas (parámetros raros, JSON roto o con tipos
 * equivocados, tipos de contenido falsos, multipart basura, sin Origin) como
 * anónimo, como usuario y como staff con MFA.
 *
 * Ninguna respuesta puede ser un 500 ni filtrar detalles internos (pila,
 * nombres de tablas, SQL).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { resetDb } from "../helpers/db";
import { apiUser, type ApiUser } from "../helpers/http";
import { mockDeezerCatalog, publish } from "../helpers/posts";
import { createUser } from "../helpers/factories";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const ROUTES = import.meta.glob<Record<string, unknown>>("/src/app/api/**/route.ts", { eager: true });
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

const RAROS = [
  "00000000-0000-0000-0000-000000000000",
  "x",
  "%00",
  "../../etc/passwd",
  "' or 1=1 --",
  "a".repeat(3000),
  "🎵‮\u0000",
  "-1",
  "NaN",
  "__proto__",
];
const CUERPOS: { tipo: string; body?: BodyInit; contentType?: string }[] = [
  { tipo: "vacío" },
  { tipo: "JSON roto", body: "{", contentType: "application/json" },
  { tipo: "null", body: "null", contentType: "application/json" },
  { tipo: "lista", body: "[1,2,3]", contentType: "application/json" },
  { tipo: "tipos equivocados", body: JSON.stringify({ id: 5, username: ["a"], visibility: { a: 1 }, media: "x", tiles: "x", cursor: 9, description: 7 }), contentType: "application/json" },
  { tipo: "anidado profundo", body: "[".repeat(5000) + "]".repeat(5000), contentType: "application/json" },
  { tipo: "prototipo", body: '{"__proto__":{"isAdmin":true},"constructor":{"prototype":{"x":1}}}', contentType: "application/json" },
  { tipo: "texto plano", body: "hola", contentType: "text/plain" },
  { tipo: "multipart falso", body: "--x\r\nbasura", contentType: "multipart/form-data; boundary=x" },
];

const FILTRA = /at .+\(.+:\d+:\d+\)|SELECT |INSERT |relation "|column "|kysely|node_modules|\.ts:\d+/i;

let user: ApiUser;
let staff: ApiUser;
let postId: string;
const hallazgos: string[] = [];

beforeAll(async () => {
  await resetDb();
  mockDeezerCatalog();
  user = await apiUser();
  staff = await apiUser({ role: "admin", mfa: true });
  const autora = await createUser();
  postId = (await publish(autora)).id;
});
afterAll(() => {
  vi.unstubAllGlobals();
  if (hallazgos.length) console.log(hallazgos.join("\n"));
});

function paramsFor(file: string, value: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of file.matchAll(/\[(\.\.\.)?([a-zA-Z]+)\]/g)) out[m[2]!] = m[1] ? value : value;
  return out;
}

async function golpe(file: string, method: string, handler: Handler, who: ApiUser | null, param: string, cuerpo: (typeof CUERPOS)[number], origin: string | null) {
  const headers = new Headers();
  if (who) headers.set("cookie", who.cookie);
  if (origin) headers.set("origin", origin);
  if (cuerpo.contentType) headers.set("content-type", cuerpo.contentType);
  const path = "/api/" + file.replace(/^\/src\/app\/api\//, "").replace(/\/route\.ts$/, "").replace(/\[(\.\.\.)?[a-zA-Z]+\]/g, encodeURIComponent(param));
  const req = new Request(`http://localhost:4000${path}?cursor=${encodeURIComponent(param)}&q=${encodeURIComponent(param)}&limit=${encodeURIComponent(param)}`, {
    method,
    headers,
    body: method === "GET" ? undefined : cuerpo.body,
  });
  let status = 0;
  let text = "";
  try {
    const res = await handler(req, { params: Promise.resolve(paramsFor(file, param)) });
    status = res.status;
    text = await res.text().catch(() => "");
  } catch (e) {
    hallazgos.push(`LANZA ${method} ${path} [${cuerpo.tipo}] ${String(e).slice(0, 160)}`);
    return;
  }
  if (status >= 500 && status !== 502 && status !== 503) hallazgos.push(`${status} ${method} ${path.slice(0, 90)} [${cuerpo.tipo}] ${text.slice(0, 160)}`);
  if (FILTRA.test(text)) hallazgos.push(`FILTRA ${method} ${path.slice(0, 90)} [${cuerpo.tipo}] ${text.slice(0, 200)}`);
}

describe("barrido HTTP de todas las rutas", () => {
  it("ninguna ruta responde 500 ni filtra detalles internos con entradas no previstas", async () => {
    let golpes = 0;
    for (const [file, mod] of Object.entries(ROUTES)) {
      if (file.includes("/auth/[...all]/")) continue; // Better Auth tiene su propia batería
      for (const method of METHODS) {
        const handler = mod[method] as Handler | undefined;
        if (typeof handler !== "function") continue;
        const params = file.includes("[") ? [...RAROS, postId] : [""];
        for (const who of [null, user, staff]) {
          for (const param of params) {
            for (const cuerpo of method === "GET" ? CUERPOS.slice(0, 1) : CUERPOS) {
              resetLocalRateLimits();
              await golpe(file, method, handler, who, param, cuerpo, "http://localhost:3000");
              golpes++;
            }
          }
          // Sin Origin (CSRF) y con un origen ajeno
          if (method !== "GET") {
            await golpe(file, method, handler, who, params[0]!, CUERPOS[4]!, null);
            await golpe(file, method, handler, who, params[0]!, CUERPOS[4]!, "https://malo.example");
            golpes += 2;
          }
        }
      }
    }
    console.log(`barrido: ${Object.keys(ROUTES).length} rutas, ${golpes} peticiones, ${hallazgos.length} hallazgos`);
    expect(hallazgos, hallazgos.slice(0, 30).join("\n")).toEqual([]);
  }, 900_000);
});
