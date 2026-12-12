import { vi } from "vitest";

type Handler = (url: URL) => unknown | undefined;

/**
 * Sustituye `fetch` por respuestas simuladas. Cada handler recibe la URL y
 * devuelve el JSON a responder, o `undefined` si no le corresponde.
 * Devuelve la lista de URLs pedidas, para comprobar llamadas.
 */
export function mockFetch(...handlers: Handler[]): string[] {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      calls.push(url.toString());
      for (const h of handlers) {
        const body = h(url);
        if (body !== undefined) return new Response(JSON.stringify(body), { status: 200 });
      }
      return new Response("not mocked", { status: 500 });
    }),
  );
  return calls;
}

const exp = () => Math.floor(Date.now() / 1000) + 3600;

/** Pista de Deezer simulada (formato real de la API). */
export function dzTrack(id: number, opts: { isrc?: string; title?: string; artist?: [number, string]; albumId?: number } = {}) {
  const [artistId, artistName] = opts.artist ?? [27, "Daft Punk"];
  return {
    id,
    readable: true,
    title: opts.title ?? `Track ${id}`,
    isrc: opts.isrc ?? `DZ${id}`,
    link: `https://www.deezer.com/track/${id}`,
    duration: 200,
    preview: `https://cdnt-preview.dzcdn.net/${id}.mp3?hdnea=exp=${exp()}~acl=x`,
    artist: { id: artistId, name: artistName },
    contributors: [{ id: artistId, name: artistName, role: "Main" }],
    album: { id: opts.albumId ?? 1, title: "Álbum", cover_xl: "https://cdn-images.dzcdn.net/cover.jpg" },
  };
}

/** Pista de iTunes simulada (formato real de la API). */
export function itTrack(id: number, opts: { title?: string; artist?: [number, string]; genre?: string } = {}) {
  const [artistId, artistName] = opts.artist ?? [5, "Daft Punk"];
  return {
    wrapperType: "track",
    kind: "song",
    trackId: id,
    trackName: opts.title ?? `Track ${id}`,
    artistId,
    artistName,
    collectionName: "Álbum",
    artworkUrl100: "https://is1-ssl.mzstatic.com/x/100x100bb.jpg",
    previewUrl: `https://audio-ssl.itunes.apple.com/${id}.m4a`,
    trackViewUrl: `https://music.apple.com/${id}`,
    trackTimeMillis: 200000,
    primaryGenreName: opts.genre ?? "Electronic",
  };
}
