import { listModerationLog } from "@/server/modules/moderation";
import { query, route } from "@/server/http/route";

export const GET = route("staff", async (_req, { viewer, url }) => ({
  entries: await listModerationLog(viewer!, { limit: query(url).limit, beforeId: Number(query(url).get("before")) || undefined }),
}));
