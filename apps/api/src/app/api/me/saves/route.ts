import { listMySaves } from "@/server/modules/interactions";
import { query, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer, url }) => listMySaves(viewer!, query(url).cursor, query(url).limit));
