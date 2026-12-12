import { following } from "@/server/modules/feed";
import { query, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer, url }) => following(viewer!, { cursor: query(url).cursor, limit: query(url).limit }));
