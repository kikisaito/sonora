import { listArcoRequests } from "@/server/modules/privacy";
import { query, route } from "@/server/http/route";

export const GET = route("staff", async (_req, { viewer, url }) =>
  listArcoRequests(viewer!, { open: url.searchParams.get("open") !== "false", cursor: query(url).cursor, limit: query(url).limit }),
);
