import { lyricsForPicker } from "@/server/modules/lyrics";
import { route } from "@/server/http/route";

/** Letra completa para elegir dónde empieza el fragmento: ?songId= o ?provider=&trackId= */
export const GET = route("user", async (_req, { viewer, url }) => {
  const q = url.searchParams;
  return { lyrics: await lyricsForPicker(viewer!, { songId: q.get("songId"), provider: q.get("provider"), trackId: q.get("trackId") }) };
});
