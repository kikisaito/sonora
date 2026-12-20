import { explore } from "@/server/modules/feed";
import { query, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer, url }) => {
  const q = query(url);
  return explore(viewer!, { genre: q.get("genre"), color: q.get("color"), cursor: q.cursor, limit: q.limit });
});
