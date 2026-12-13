import { listLikers } from "@/server/modules/interactions";
import { query, route } from "@/server/http/route";

export const GET = route<{ id: string }>("user", async (_req, { viewer, params, url }) =>
  listLikers(viewer!, params.id, query(url).cursor, query(url).limit),
);
