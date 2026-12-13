import { listFollowRequests } from "@/server/modules/social";
import { query, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer, url }) => listFollowRequests(viewer!, query(url).cursor, query(url).limit));
