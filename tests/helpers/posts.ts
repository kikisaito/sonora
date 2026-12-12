import { createPost, type CreatePostInput } from "@/server/modules/posts";
import type { Viewer } from "@/server/core/viewer";
import { dzTrack, mockFetch } from "./fetch";

/** Simula Deezer respondiendo cualquier /track/:id (género "Pop"). */
export function mockDeezerCatalog(): string[] {
  return mockFetch(
    (u) => {
      const m = u.hostname === "api.deezer.com" && u.pathname.match(/^\/track\/(\d+)$/);
      return m ? dzTrack(Number(m[1]), { isrc: `ISRC${m[1]}` }) : undefined;
    },
    (u) => (u.hostname === "api.deezer.com" && u.pathname.startsWith("/album/") ? { genres: { data: [{ name: "Pop" }] } } : undefined),
  );
}

let trackSeq = 1000;

/** Publica un post de prueba (requiere mockDeezerCatalog activo). */
export function publish(viewer: Viewer, input: Partial<CreatePostInput> = {}) {
  return createPost(viewer, { provider: "deezer", providerTrackId: String(trackSeq++), ...input });
}
