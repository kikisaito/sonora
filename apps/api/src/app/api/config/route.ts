import { env } from "@/server/core/env";
import { playerMode } from "@/server/modules/catalog";
import { gifsEnabled } from "@/server/modules/gifs";
import { lyricsEnabled } from "@/server/modules/lyrics";
import { route } from "@/server/http/route";

/** Configuración pública que necesita la interfaz (sin secretos). */
export const GET = route("public", async () => {
  const e = env();
  return { playerMode: playerMode(), googleSignIn: Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET), gifs: gifsEnabled(), lyrics: lyricsEnabled() };
});
