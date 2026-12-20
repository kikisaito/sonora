import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetBreakers } from "@/server/core/http-client";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { explore, parseColor } from "@/server/modules/feed";
import { dominantColor } from "@/server/modules/media";
import { computePostColors, createPost } from "@/server/modules/posts";
import { db } from "@/server/core/db";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { dzTrack } from "../helpers/fetch";

const solid = (r: number, g: number, b: number) => sharp({ create: { width: 64, height: 64, channels: 3, background: { r, g, b } } }).png().toBuffer();

/** Negro con una franja de color que ocupa `share` del alto. */
async function stripe(share: number, rgb: [number, number, number]) {
  const h = Math.round(64 * share);
  const band = await sharp({ create: { width: 64, height: h, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } } }).png().toBuffer();
  return sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 0, b: 0 } } })
    .composite([{ input: band, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

/** Distancia al rojo en el círculo de tonos. */
const redness = (h: number) => Math.min(h, 360 - h);

const COLORS: Record<string, [number, number, number]> = {
  rojo: [220, 30, 40],
  azul: [30, 70, 210],
  negro: [8, 8, 8],
  verde: [40, 170, 70],
};

/** Deezer simulado: cada pista tiene la portada del color que dice su título. */
function mockCatalog(fail = new Set<string>()) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const u = new URL(String(input));
      calls.push(u.toString());
      const t = u.hostname === "api.deezer.com" && u.pathname.match(/^\/track\/(\d+)$/);
      if (t) {
        const id = Number(t[1]);
        const color = Object.keys(COLORS)[id % 4]!;
        return Response.json({ ...dzTrack(id, { title: color }), album: { id, title: "Álbum", cover_xl: `https://cdn-images.dzcdn.net/images/cover/${color}/1000x1000-000000-80-0-0.jpg` } });
      }
      if (u.hostname === "api.deezer.com" && u.pathname.startsWith("/album/")) return Response.json({ genres: { data: [{ name: "Pop" }] } });
      const c = u.hostname === "cdn-images.dzcdn.net" && u.pathname.match(/\/cover\/(\w+)\//);
      if (c) {
        if (fail.has(c[1]!)) return new Response("no", { status: 404 });
        const [r, g, b] = COLORS[c[1]!]!;
        return new Response(new Uint8Array(await solid(r, g, b)), { status: 200, headers: { "content-type": "image/png" } });
      }
      return new Response("not mocked", { status: 500 });
    }),
  );
  return calls;
}

beforeEach(async () => {
  await resetDb();
  resetBreakers();
  resetLocalRateLimits();
});
afterEach(() => vi.unstubAllGlobals());

describe("color dominante (dominantColor)", () => {
  it("una portada de un solo color da ese color", async () => {
    const c = (await dominantColor(await solid(220, 30, 40)))!;
    expect(c.hex).toBe("#dc1e28");
    expect(redness(c.hue)).toBeLessThanOrEqual(6);
    expect(c.sat).toBeGreaterThan(60);
  });

  it("un disco negro con un 30 % de rojo «es rojo»; con un 5 %, negro", async () => {
    expect(redness((await dominantColor(await stripe(0.3, [220, 30, 40])))!.hue)).toBeLessThanOrEqual(6);
    expect((await dominantColor(await stripe(0.05, [220, 30, 40])))!.lum).toBeLessThan(14);
  });

  it("lo que no es una imagen no rompe: devuelve null o falla controlado", async () => {
    await expect(dominantColor(Buffer.from("no soy una imagen"))).rejects.toThrow();
  });
});

describe("filtro por color de Explorar", () => {
  it("el worker calcula los colores y Explorar filtra por tono (rojo no trae azul)", async () => {
    const u = await createUser();
    const calls = mockCatalog();
    // ids 1000..1007: rojo, azul, negro, verde (×2)
    for (let i = 0; i < 8; i++) await createPost(u, { provider: "deezer", providerTrackId: String(1000 + i) });
    expect(await computePostColors(40)).toBe(8);
    // Se pidió la portada pequeña (250 px), no la de 1000
    expect(calls.filter((c) => c.includes("/cover/")).every((c) => c.includes("/250x250-"))).toBe(true);

    const titles = async (color: string) => (await explore(u, { color })).items.map((p) => p.song.title);
    expect(new Set(await titles("ff0000"))).toEqual(new Set(["rojo"]));
    expect(new Set(await titles("#1e46d2"))).toEqual(new Set(["azul"]));
    expect(new Set(await titles("000000"))).toEqual(new Set(["negro"]));
    expect(await titles("ff0000")).toHaveLength(2);
    // Sin color: todo
    expect((await explore(u)).items).toHaveLength(8);
    // Una segunda pasada no vuelve a descargar nada
    expect(await computePostColors(40)).toBe(0);
  });

  it("un color mal escrito se rechaza (nunca quita el filtro)", async () => {
    const u = await createUser();
    await expect(explore(u, { color: "rojo" })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(explore(u, { color: "#12345g" })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(explore(u, { color: "' OR 1=1 --" })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(parseColor("#FFFFFF")).toEqual({ hue: 0, sat: 0, lum: 100 });
  });

  it("si la portada falla se apunta sin color y se reintenta pasado un día", async () => {
    const u = await createUser();
    mockCatalog(new Set(["rojo"]));
    await createPost(u, { provider: "deezer", providerTrackId: "1000" }); // rojo
    expect(await computePostColors()).toBe(1);
    const row = await db().selectFrom("post_colors").selectAll().executeTakeFirstOrThrow();
    expect(row.hex).toBeNull();
    expect(await computePostColors()).toBe(0);
    // Pasa un día: se reintenta y esta vez sí hay portada
    mockCatalog();
    await db().updateTable("post_colors").set({ checked_at: new Date(Date.now() - 25 * 3600_000) }).execute();
    expect(await computePostColors()).toBe(1);
    expect((await db().selectFrom("post_colors").select("hex").executeTakeFirstOrThrow()).hex).toBe("#dc1e28");
  });

  it("solo se calculan las publicaciones descubribles", async () => {
    const u = await createUser();
    mockCatalog();
    await createPost(u, { provider: "deezer", providerTrackId: "1000", visibility: "followers" });
    expect(await computePostColors()).toBe(0);
  });
});
