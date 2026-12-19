/**
 * Estrés y escenarios no previstos, cuarta ronda (v3.11): las rutas más
 * pedidas bajo ráfaga (sesión y géneros, ahora con caché y una sola consulta),
 * cabeceras hostiles, cursores de otra persona y una cuenta que se borra
 * mientras sus peticiones siguen llegando.
 *
 * Regla común: nunca un 500 ni un detalle interno en la respuesta.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { forYou } from "@/server/modules/feed";
import { GET as genres } from "@/app/api/genres/route";
import { GET as session } from "@/app/api/session/route";
import { POST as tour } from "@/app/api/me/tour/route";
import { GET as forYouRoute } from "@/app/api/feed/for-you/route";
import { resetDb } from "../helpers/db";
import { apiUser, call, type ApiUser } from "../helpers/http";
import { mockDeezerCatalog, publish } from "../helpers/posts";
import { createUser } from "../helpers/factories";

const FILTRA = /at .+\(.+:\d+:\d+\)|SELECT |INSERT |relation "|column "|kysely|node_modules|\.ts:\d+/i;
type Handler = (req: Request, ctx?: never) => Promise<Response>;

let ana: ApiUser;
beforeAll(async () => {
  await resetDb();
  mockDeezerCatalog();
  ana = await apiUser();
  // 30 posts de 3 autoras (el límite de publicar es por persona y también se cuenta en la BD)
  for (let k = 0; k < 3; k++) {
    const autora = await createUser();
    for (let i = 0; i < 10; i++) await publish(autora);
  }
  resetLocalRateLimits();
});
afterAll(() => resetLocalRateLimits());

/** Petición cruda (para cabeceras que `call` no deja poner). */
async function crudo(handler: Handler, init: { method?: string; path?: string; headers?: Record<string, string>; body?: string }) {
  const res = await handler(new Request(`http://localhost:4000${init.path ?? "/api/x"}`, { method: init.method ?? "GET", headers: init.headers, body: init.body }), {
    params: Promise.resolve({}),
  } as never);
  return { status: res.status, text: await res.text() };
}

describe("las rutas más pedidas bajo ráfaga", () => {
  it("300 peticiones a la vez a /api/session con la misma cuenta: todas bien y coherentes", async () => {
    const r = await Promise.all(Array.from({ length: 300 }, () => call(session as Handler, { user: ana })));
    expect(r.filter((x) => x.status !== 200)).toEqual([]);
    expect(new Set(r.map((x) => `${x.body.account.id}:${x.body.account.hasPassword}:${x.body.account.tourPending}`)).size).toBe(1);
    expect(r[0]!.body.account.hasPassword).toBe(true);
  }, 60_000);

  it("500 peticiones anónimas a /api/genres: todas iguales y la BD apenas se entera", async () => {
    const r = await Promise.all(Array.from({ length: 500 }, () => call(genres as Handler)));
    expect(r.filter((x) => x.status !== 200)).toEqual([]);
    expect(new Set(r.map((x) => JSON.stringify(x.body))).size).toBe(1);
    expect(r[0]!.body.genres.length).toBeGreaterThan(10);
  }, 60_000);
});

describe("cabeceras hostiles", () => {
  const ORIGENES_MALOS = [
    "null",
    "http://localhost:3000.evil.com",
    "http://localhost:3000@evil.com",
    "HTTP://LOCALHOST:3000",
    "http://localhost:3000/",
    "http://localhost:30000",
    "https://localhost:3000",
    // (" http://localhost:3000" no cuenta: HTTP quita los espacios de los extremos de
    // una cabecera, así que llega como el origen bueno; ningún navegador lo manda así)
    "http://localhost:3000\r\nx: y".replace(/[\r\n]/g, ""),
  ];

  it("ningún origen parecido al bueno pasa la protección CSRF", async () => {
    for (const origin of ORIGENES_MALOS) {
      const r = await crudo(tour as Handler, { method: "POST", path: "/api/me/tour", headers: { origin, cookie: ana.cookie } });
      expect(r.status, `origen ${JSON.stringify(origin)}`).toBe(403);
    }
  });

  it("cookies enormes, repetidas o rotas: 401 o 200, nunca 500 ni detalles internos", async () => {
    const cookies = [
      "a=" + "x".repeat(64_000),
      Array.from({ length: 300 }, (_, i) => `c${i}=${i}`).join("; "),
      "better-auth.session_token=%%%",
      "better-auth.session_token=" + "A".repeat(5000),
      "better-auth.session_token=; better-auth.session_token=otra",
      `${ana.cookie}; ${ana.cookie}`,
      "better-auth.session_token=\u0000\u0001",
      "=; ;;; =x",
    ];
    for (const cookie of cookies) {
      const r = await crudo(session as Handler, { headers: { cookie: cookie.replace(/[^\t\x20-\x7e]/g, "") } });
      expect(r.status, cookie.slice(0, 40)).toBeLessThan(500);
      expect(r.text).not.toMatch(FILTRA);
    }
  });

  it("X-HTTP-Method-Override no convierte un POST en otra cosa", async () => {
    const r = await crudo(tour as Handler, {
      method: "POST",
      path: "/api/me/tour",
      headers: { origin: "http://localhost:3000", cookie: ana.cookie, "x-http-method-override": "DELETE", "x-method-override": "PUT" },
    });
    expect(r.status).toBe(201);
  });

  it("una consulta de 100 KB y rutas con caracteres raros no rompen nada", async () => {
    const q = "q=" + "%F0%9F%8E%B5".repeat(8000);
    for (const path of [`/api/feed/for-you?${q}`, "/api/feed/for-you?cursor=%00", "/api/feed/for-you?cursor=-1&cursor=2", "/api/feed/for-you?sessionId[]=x"]) {
      const r = await crudo(forYouRoute as Handler, { path, headers: { cookie: ana.cookie } });
      expect(r.status, path.slice(0, 60)).toBeLessThan(500);
      expect(r.text).not.toMatch(FILTRA);
    }
  });
});

describe("cursores y sesiones de otra persona", () => {
  it("la sesión de «Para ti» de otra persona no se puede leer: se crea una propia", async () => {
    const a = await createUser();
    const b = await createUser();
    resetLocalRateLimits();
    const pa = await forYou(a, { limit: 5 });
    expect(pa.sessionId).toBeTruthy();
    const pb = await forYou(b, { sessionId: pa.sessionId, cursor: "5", limit: 5 });
    expect(pb.sessionId).not.toBe(pa.sessionId);
  });
});

describe("una cuenta que se borra con peticiones en vuelo", () => {
  it("50 peticiones mientras se desactiva: 200 o 401, nunca 500", async () => {
    const ella = await apiUser();
    resetLocalRateLimits();
    const enVuelo = Array.from({ length: 50 }, (_, i) =>
      i % 2 ? call(session as Handler, { user: ella }) : call(tour as Handler, { method: "POST", path: "/api/me/tour", user: ella }),
    );
    const borrar = db().updateTable("users").set({ status: "deactivated", deactivated_at: new Date() }).where("id", "=", ella.id).execute();
    const r = await Promise.all(enVuelo);
    await borrar;
    const malos = r.filter((x) => ![200, 201, 401, 403, 429].includes(x.status));
    expect(malos.map((x) => `${x.status} ${JSON.stringify(x.body).slice(0, 80)}`)).toEqual([]);
    // Y después, ya sin acceso
    const tras = await call(tour as Handler, { method: "POST", path: "/api/me/tour", user: ella });
    expect([401, 403]).toContain(tras.status);
  }, 60_000);
});
