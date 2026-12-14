/**
 * GIF de GIPHY (publicaciones, comentarios y Space) y vídeos en publicaciones.
 * GIPHY se simula: las pruebas nunca dependen de la red.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { resetEnvCache } from "@/server/core/env";
import { resetBreakers } from "@/server/core/http-client";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { addComment, listComments } from "@/server/modules/comments";
import { clearGifCache, gifsEnabled, searchGifs } from "@/server/modules/gifs";
import { deletePost, editPost, getPost } from "@/server/modules/posts";
import { getSpace, saveSpace } from "@/server/modules/space";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { dzTrack, mockFetch } from "../helpers/fetch";
import { testImage, testMp4 } from "../helpers/images";
import { publish } from "../helpers/posts";

const KEY = "testgiphykey1234567890";

function giphyGif(id: string, host = "media1.giphy.com") {
  return {
    id,
    title: `Gato‮ ${id}`,
    images: {
      downsized_medium: { url: `https://${host}/media/${id}/giphy.gif`, webp: `https://${host}/media/${id}/giphy.webp`, width: "480", height: "270" },
      fixed_width: { url: `https://${host}/media/${id}/200w.gif`, webp: `https://${host}/media/${id}/200w.webp`, width: "200", height: "113" },
    },
  };
}

/** Deezer y GIPHY simulados a la vez. Devuelve las URLs pedidas. */
function mockAll() {
  return mockFetch(
    (u) => {
      const m = u.hostname === "api.deezer.com" && u.pathname.match(/^\/track\/(\d+)$/);
      return m ? dzTrack(Number(m[1]), { isrc: `ISRC${m[1]}` }) : undefined;
    },
    (u) => (u.hostname === "api.deezer.com" && u.pathname.startsWith("/album/") ? { genres: { data: [{ name: "Pop" }] } } : undefined),
    (u) => {
      if (u.hostname !== "api.giphy.com") return undefined;
      if (u.pathname === "/v1/gifs/search" || u.pathname === "/v1/gifs/trending") {
        return { data: [giphyGif("abc123"), giphyGif("bad1", "evil.example.com"), { id: "../x" }], pagination: { total_count: 100 } };
      }
      const m = u.pathname.match(/^\/v1\/gifs\/([A-Za-z0-9]+)$/);
      if (m?.[1] === "gone") return { data: null };
      return m ? { data: giphyGif(m[1]!) } : undefined;
    },
  );
}

beforeEach(async () => {
  await resetDb();
  vi.stubEnv("GIPHY_API_KEY", KEY);
  resetEnvCache();
  clearGifCache();
  resetBreakers();
  resetLocalRateLimits();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("buscador de GIF", () => {
  it("devuelve solo GIF con URLs de la CDN de GIPHY y textos limpios; la clave no sale", async () => {
    const calls = mockAll();
    const ana = await createUser();
    const page = await searchGifs(ana, "  Gatos  ");
    expect(page.items.map((g) => g.id)).toEqual(["abc123"]);
    expect(page.items[0]!.url).toBe("https://media1.giphy.com/media/abc123/giphy.webp");
    expect(page.items[0]!.title).not.toContain("‮");
    expect(JSON.stringify(page)).not.toContain(KEY);
    expect(page.next).toBe(24);
    // La misma búsqueda no vuelve a llamar a GIPHY (caché)
    await searchGifs(ana, "gatos");
    expect(calls.filter((c) => c.includes("api.giphy.com"))).toHaveLength(1);
    expect(calls[0]).toContain("rating=pg-13");
  });

  it("sin clave, el buscador está apagado", async () => {
    vi.stubEnv("GIPHY_API_KEY", "");
    resetEnvCache();
    mockAll();
    expect(gifsEnabled()).toBe(false);
    await expectAppError(searchGifs(await createUser(), "x"), ["UNAVAILABLE"]);
  });
});

describe("publicaciones con GIF o vídeo", () => {
  it("guarda el GIF resuelto por la API a partir del id", async () => {
    mockAll();
    const ana = await createUser();
    const post = await publish(ana, { gifId: "abc123" });
    expect(post.gif).toEqual({ id: "abc123", url: "https://media1.giphy.com/media/abc123/giphy.webp", width: 480, height: 270 });
    expect(post.videoUrl).toBeNull();
    // Se sigue usando la portada como imagen (barra del reproductor, Explorar)
    expect(post.imageUrl).toBeTruthy();
  });

  it("no acepta ids raros ni GIF que GIPHY ya no tiene", async () => {
    mockAll();
    const ana = await createUser();
    await expectAppError(publish(ana, { gifId: "https://evil.example/x.gif" }), ["VALIDATION"]);
    await expectAppError(publish(ana, { gifId: "gone" }), ["NOT_FOUND"]);
  });

  it("la BD tampoco acepta una URL que no sea de GIPHY", async () => {
    mockAll();
    const post = await publish(await createUser());
    await expect(
      db().updateTable("posts").set({ gif_id: "x1", gif_url: "https://evil.example/x.gif" }).where("id", "=", post.id).execute(),
    ).rejects.toThrow();
  });

  it("sube un vídeo corto, lo sirve firmado y lo borra con el post", async () => {
    mockAll();
    const ana = await createUser();
    const { createPost } = await import("@/server/modules/posts");
    const withVideo = await createPost(ana, { provider: "deezer", providerTrackId: "777" }, null, testMp4(5));
    expect(withVideo.videoUrl).toMatch(/^https?:\/\//);
    expect(withVideo.gif).toBeNull();
    const row = await db().selectFrom("posts").select("video_path").where("id", "=", withVideo.id).executeTakeFirstOrThrow();
    await deletePost(ana, withVideo.id);
    await db().deleteFrom("posts").where("id", "=", withVideo.id).execute();
    const queued = await db().selectFrom("storage_deletions").select("path").where("path", "=", row.video_path!).execute();
    expect(queued).toHaveLength(1);
  });

  it("solo una cosa: foto, vídeo o GIF", async () => {
    mockAll();
    const ana = await createUser();
    const { createPost } = await import("@/server/modules/posts");
    await expectAppError(createPost(ana, { provider: "deezer", providerTrackId: "778", gifId: "abc123" }, await testImage(), null), ["VALIDATION"]);
    await expectAppError(createPost(ana, { provider: "deezer", providerTrackId: "779" }, await testImage(), testMp4(3)), ["VALIDATION"]);
  });

  it("al editar no se puede cambiar el GIF", async () => {
    mockAll();
    const ana = await createUser();
    const post = await publish(ana, { gifId: "abc123" });
    await editPost(ana, post.id, { description: "nuevo texto" });
    expect((await getPost(ana, post.id)).gif?.id).toBe("abc123");
    await expect(db().updateTable("posts").set({ gif_id: null, gif_url: null }).where("id", "=", post.id).execute()).rejects.toThrow(/Solo se pueden editar/);
  });
});

describe("comentarios con GIF", () => {
  it("se puede comentar solo con un GIF, o con texto y GIF; vacío no", async () => {
    mockAll();
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const post = await publish(ana);
    const c = await addComment(beto, post.id, { gifId: "abc123" });
    expect(c.body).toBe("");
    expect(c.gif?.url).toBe("https://media1.giphy.com/media/abc123/giphy.webp");
    await addComment(beto, post.id, { body: "jaja", gifId: "abc123" });
    await expectAppError(addComment(beto, post.id, { body: "   " }), ["VALIDATION"]);
    const list = await listComments(ana, post.id);
    expect(list.items.map((x) => [x.body, x.gif?.id ?? null])).toEqual([
      ["", "abc123"],
      ["jaja", "abc123"],
    ]);
  });
});

describe("Space con GIF", () => {
  it("una ficha de foto puede ser un GIF de GIPHY; un vídeo no", async () => {
    mockAll();
    const ana = await createUser();
    const space = await saveSpace(ana, { tiles: [{ kind: "photo", gifId: "abc123", text: "mood" }] });
    expect(space.tiles[0]!.gif?.id).toBe("abc123");
    expect(space.tiles[0]!.media).toBeNull();
    expect((await getSpace(ana, ana.username!)).tiles[0]!.gif?.url).toContain("giphy.com");
    await expectAppError(saveSpace(ana, { tiles: [{ kind: "video", gifId: "abc123" } as never] }), ["VALIDATION"]);
  });
});
