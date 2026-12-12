import { forYou } from "@/server/modules/feed";
import { query, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer, url }) => {
  const q = query(url);
  return forYou(viewer!, { sessionId: q.get("session"), cursor: q.cursor, limit: q.limit });
});
