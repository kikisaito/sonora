/**
 * Denegación de servicio en la capa de aplicación (L7). Los ataques
 * volumétricos (L3/L4) se frenan en la CDN/WAF, no aquí (docs/SEGURIDAD.md §7).
 *
 * Objetivo: que una avalancha de peticiones se rechace BARATO (en memoria,
 * sin tocar la BD) y que el servidor siga respondiendo a los demás.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "kysely";
import { db } from "@/server/core/db";
import { AppError } from "@/server/core/errors";
import { rateLimit, LIMITS } from "@/server/core/rate-limit";
import { forYou } from "@/server/modules/feed";
import { unlike } from "@/server/modules/interactions";
import { removeFollower } from "@/server/modules/social";
import { clearStatus } from "@/server/modules/space";
import { searchTracks } from "@/server/modules/catalog";
import { clearSearchCache } from "@/server/modules/catalog/service";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  clearSearchCache();
});
afterEach(() => vi.unstubAllGlobals());

async function loadGuard() {
  const mod = (await import("@/server/core/ip-guard").catch(() => null)) as
    typeof import("@/server/core/ip-guard") | null;
  expect(mod, "falta el limitador por IP (core/ip-guard.ts)").not.toBeNull();
  return mod!;
}

describe("limitador por IP en memoria (primera barrera)", () => {
  it("una IP que inunda se corta tras la ráfaga, con Retry-After", async () => {
    const { createIpGuard } = await loadGuard();
    const guard = createIpGuard();
    const decisions = Array.from({ length: 1000 }, () =>
      guard.check("198.51.100.1", "/api/feed", 0),
    );
    const rejected = decisions.filter((d) => !d.ok);
    expect(rejected.length).toBeGreaterThan(800);
    expect(rejected[0]).toMatchObject({ status: 429 });
    expect(rejected[0]!.retryAfterSec).toBeGreaterThan(0);
    // Otra IP no se ve afectada
    expect(guard.check("198.51.100.2", "/api/feed", 0).ok).toBe(true);
  });

  it("las rutas de login tienen una ráfaga mucho menor", async () => {
    const { createIpGuard } = await loadGuard();
    const guard = createIpGuard();
    const ok = Array.from({ length: 100 }, () =>
      guard.check("198.51.100.3", "/api/auth/sign-in/email", 0),
    ).filter((d) => d.ok);
    expect(ok.length).toBeLessThanOrEqual(30);
  });

  it("la cuota se recupera con el tiempo", async () => {
    const { createIpGuard } = await loadGuard();
    const guard = createIpGuard();
    for (let i = 0; i < 500; i++) guard.check("198.51.100.4", "/x", 0);
    expect(guard.check("198.51.100.4", "/x", 0).ok).toBe(false);
    expect(guard.check("198.51.100.4", "/x", 60_000).ok).toBe(true);
  });

  it("rotar millones de IPs no agota la memoria (tabla acotada)", async () => {
    const { createIpGuard } = await loadGuard();
    const guard = createIpGuard({ maxEntries: 10_000 });
    for (let i = 0; i < 200_000; i++)
      guard.check(
        `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`,
        "/x",
        0,
      );
    expect(guard.size()).toBeLessThanOrEqual(10_000);
  });

  it("IPv6: todas las direcciones de un mismo /64 cuentan como una", async () => {
    const { createIpGuard } = await loadGuard();
    const guard = createIpGuard();
    const results = Array.from({ length: 1000 }, (_, i) =>
      guard.check(`2001:db8:1:2:${i.toString(16)}::1`, "/x", 0),
    );
    // Ráfaga de 200 para el /64 entero: las otras 800 se rechazan
    expect(results.filter((d) => !d.ok).length).toBe(800);
  });

  it("muchas IPs a la vez: el límite global protege el proceso con 503", async () => {
    const { createIpGuard } = await loadGuard();
    const guard = createIpGuard({ globalBurst: 2000, globalPerSec: 500 });
    let unavailable = 0;
    for (let i = 0; i < 5000; i++)
      if (guard.check(`203.0.113.${i % 250}-${i}`, "/x", 0).status === 503)
        unavailable++;
    expect(unavailable).toBeGreaterThan(2500);
  });

  it("es barato: 100 000 comprobaciones en menos de 300 ms", async () => {
    const { createIpGuard } = await loadGuard();
    const guard = createIpGuard();
    const t = performance.now();
    for (let i = 0; i < 100_000; i++)
      guard.check(`192.0.2.${i % 200}`, "/x", 0);
    expect(performance.now() - t).toBeLessThan(300);
  });

  it("la IP sale de la cabecera del proxy de confianza, no de lo que inventa el cliente", async () => {
    const { clientIp } = await loadGuard();
    // El cliente pone una IP falsa al principio; el proxy de confianza añade la real al final
    const h = new Headers({
      "x-forwarded-for": "1.2.3.4, 9.9.9.9, 198.51.100.77",
    });
    expect(clientIp(h, "x-forwarded-for")).toBe("198.51.100.77");
    expect(
      clientIp(
        new Headers({ "cf-connecting-ip": "198.51.100.8" }),
        "cf-connecting-ip",
      ),
    ).toBe("198.51.100.8");
    expect(clientIp(new Headers(), "x-forwarded-for")).toBe("unknown");
  });

  it("detrás de Vercel → Railway usa la IP que pone Vercel; sin Vercel, la de Railway", async () => {
    const { clientIp, DEFAULT_CLIENT_IP_HEADERS } = await loadGuard();
    // Por Vercel: x-real-ip es la IP de Vercel (la pone Railway); la del visitante viene aparte
    const viaVercel = new Headers({ "x-vercel-forwarded-for": "198.51.100.20", "x-real-ip": "54.215.251.72", "x-forwarded-for": "198.51.100.20, 54.215.251.72" });
    expect(clientIp(viaVercel, DEFAULT_CLIENT_IP_HEADERS)).toBe("198.51.100.20");
    // Directo a Railway: solo x-real-ip, que pone Railway con quien se conecta
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.9" }), DEFAULT_CLIENT_IP_HEADERS)).toBe("203.0.113.9");
    // Basura en la cabecera: se pasa a la siguiente
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "<script>", "x-real-ip": "203.0.113.9" }), DEFAULT_CLIENT_IP_HEADERS)).toBe("203.0.113.9");
    expect(clientIp(new Headers({ "x-vercel-forwarded-for": "2001:db8::1" }), DEFAULT_CLIENT_IP_HEADERS)).toBe("2001:db8::1");
  });
});

describe("proxy de Next.js", () => {
  async function loadProxy() {
    const mod = (await import("@/proxy").catch(() => null)) as {
      proxy?: (
        r: Request,
      ) => Promise<Response | undefined> | Response | undefined;
      config?: { matcher: unknown };
    } | null;
    expect(mod?.proxy, "falta src/proxy.ts").toBeTypeOf("function");
    return mod!;
  }

  it("responde 429 a una IP que inunda la API", async () => {
    const { proxy } = await loadProxy();
    const { NextRequest } = await import("next/server");
    let last: Response | undefined;
    for (let i = 0; i < 400; i++) {
      last =
        (await proxy!(
          new NextRequest("http://localhost:3000/api/x", {
            headers: { "x-forwarded-for": "198.51.100.200" },
          }),
        )) ?? undefined;
    }
    expect(last?.status).toBe(429);
    expect(last?.headers.get("retry-after")).toBeTruthy();
  });

  it("rechaza cuerpos enormes antes de leerlos (413)", async () => {
    const { proxy } = await loadProxy();
    const { NextRequest } = await import("next/server");
    const res = await proxy!(
      new NextRequest("http://localhost:3000/api/posts", {
        method: "POST",
        headers: {
          "content-length": String(50 * 1024 * 1024),
          "x-forwarded-for": "198.51.100.201",
        },
      }),
    );
    expect(res?.status).toBe(413);
  });

  it("aplica el límite de cada ruta exacta (fotos 10 MB, vídeos 20 MB, el resto 1 MB) y pide longitud", async () => {
    const { proxy } = await loadProxy();
    const { NextRequest } = await import("next/server");
    const MB = 1024 * 1024;
    let ip = 10;
    const send = async (
      path: string,
      bytes: number | null,
      extra: Record<string, string> = {},
    ) => {
      const headers: Record<string, string> = {
        "x-forwarded-for": `198.51.100.${ip++}`,
        ...extra,
      };
      if (bytes !== null) headers["content-length"] = String(bytes);
      const res = await proxy!(
        new NextRequest(`http://localhost:3000${path}`, {
          method: "POST",
          headers,
        }),
      );
      return res?.status ?? 200; // sin respuesta = sigue hacia la ruta
    };
    // Antes, avatar y portada caían en el límite de 1 MB por no estar en la lista
    expect(await send("/api/me/avatar", 8 * MB)).not.toBe(413);
    expect(await send("/api/me/banner", 8 * MB)).not.toBe(413);
    expect(await send("/api/me/avatar", 12 * MB)).toBe(413);
    expect(await send("/api/me/space/media", 19 * MB)).not.toBe(413);
    expect(await send("/api/me/space/media", 22 * MB)).toBe(413);
    // Un prefijo no hereda el límite grande
    expect(await send("/api/posts/abc/like", 2 * MB)).toBe(413);
    expect(await send("/api/me/space", 2 * MB)).toBe(413);
    // Cuerpo troceado sin longitud: no se puede medir antes de leerlo
    expect(
      await send("/api/posts", null, { "transfer-encoding": "chunked" }),
    ).toBe(411);
  });

  it("no se ejecuta en archivos estáticos", async () => {
    const { config } = await loadProxy();
    expect(JSON.stringify(config?.matcher)).toContain("_next/static");
  });
});

describe("límites por usuario sin martillear la BD", () => {
  it("superado el límite, los siguientes rechazos no escriben en Postgres", async () => {
    const u = await createUser();
    const max = LIMITS.search.max;
    const results = await Promise.allSettled(
      Array.from({ length: max + 300 }, () => rateLimit("search", u.id)),
    );
    expect(
      results.filter((r) => r.status === "rejected").length,
    ).toBeGreaterThanOrEqual(300);
    const row = await db()
      .selectFrom("rate_limits")
      .select("count")
      .where("key", "=", `search:${u.id}`)
      .executeTakeFirstOrThrow();
    // Si cada rechazo escribiera, count sería max + 300
    expect(row.count).toBeLessThan(max + 50);
  });
});

describe("acciones de deshacer también limitadas", () => {
  async function exhaust(
    max: number,
    action: () => Promise<unknown>,
  ): Promise<unknown> {
    for (let i = 0; i < max; i++) await action();
    return action().catch((e: unknown) => e);
  }

  it("quitar el estado, eliminar seguidores y quitar me gusta tienen su tope", async () => {
    const ana = await createUser();
    const ruido = "00000000-0000-7000-8000-000000000000";
    for (const [max, action] of [
      [LIMITS.profile.max, () => clearStatus(ana)],
      [LIMITS.follow.max, () => removeFollower(ana, ruido)],
      [LIMITS.interaction.max, () => unlike(ana, ruido)],
    ] as const) {
      const err = await exhaust(max, action);
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("RATE_LIMITED");
    }
  });
});

describe("descarte de carga en la BD", () => {
  it("con el pool saturado responde 503 al instante en vez de encolar sin fin", async () => {
    const t = performance.now();
    const results = await Promise.allSettled(
      Array.from({ length: 200 }, () =>
        sql`select pg_sleep(0.3)`.execute(db()),
      ),
    );
    const shed = results.filter(
      (r) =>
        r.status === "rejected" &&
        (r.reason as AppError).code === ("UNAVAILABLE" as never),
    );
    expect(
      shed.length,
      "nadie fue descartado: todas las peticiones esperan en cola",
    ).toBeGreaterThan(50);
    expect(
      (shed[0]?.status === "rejected" && (shed[0].reason as AppError).status) ||
        0,
    ).toBe(503);
    expect(performance.now() - t).toBeLessThan(5000);
  });
});

describe("cortacircuitos con proveedores caídos", () => {
  it("tras varios fallos seguidos, deja de llamar a Deezer y falla al instante", async () => {
    const u = await createUser();
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls++;
        throw new Error("ECONNRESET");
      }),
    );
    for (let i = 0; i < 20; i++) {
      clearSearchCache();
      await searchTracks(`consulta ${i}`, 5, u).catch(() => undefined);
    }
    // Sin cortacircuitos serían 40 llamadas (Deezer + iTunes por búsqueda)
    expect(calls).toBeLessThan(15);
  });
});

describe("Para ti: el ranking (lo más caro) no se puede martillear", () => {
  it("30 aperturas seguidas sin sesión reutilizan el ranking reciente", async () => {
    mockDeezerCatalog();
    const [yo, autor] = await Promise.all([createUser(), createUser()]);
    await publish(autor);
    for (let i = 0; i < 30; i++) await forYou(yo).catch(() => undefined);
    const sessions = await db()
      .selectFrom("feed_sessions")
      .select("id")
      .where("user_id", "=", yo.id)
      .execute();
    expect(sessions.length).toBeLessThanOrEqual(2);
  });

  it("10 aperturas simultáneas calculan el ranking una sola vez", async () => {
    mockDeezerCatalog();
    const [yo, autor] = await Promise.all([createUser(), createUser()]);
    await publish(autor);
    const pages = await Promise.all(
      Array.from({ length: 10 }, () => forYou(yo)),
    );
    expect(new Set(pages.map((p) => p.sessionId)).size).toBe(1);
  });
});
