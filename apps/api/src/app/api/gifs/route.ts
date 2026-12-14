import { route } from "@/server/http/route";
import { searchGifs } from "@/server/modules/gifs";

/** Buscador de GIF (GIPHY). Sin ?q=, los populares. ?offset= para pedir más. */
export const GET = route("user", async (req, { viewer }) => {
  const url = new URL(req.url);
  return searchGifs(viewer!, url.searchParams.get("q"), Number(url.searchParams.get("offset") ?? 0));
});
