import { listByHashtag } from "@/server/modules/posts";
import { query, route } from "@/server/http/route";

export const GET = route<{ tag: string }>("user", async (_req, { viewer, params, url }) =>
  listByHashtag(viewer!, decodeURIComponent(params.tag), query(url).cursor, query(url).limit),
);
