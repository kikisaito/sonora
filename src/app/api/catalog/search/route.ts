import { searchTracks } from "@/server/modules/catalog";
import { query, route } from "@/server/http/route";

/** Buscar canciones en el proveedor para publicar. */
export const GET = route("user", async (_req, { viewer, url }) => ({
  results: await searchTracks(query(url).get("q") ?? "", 20, viewer!),
}));
