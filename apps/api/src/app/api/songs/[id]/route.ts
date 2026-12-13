import { getSong } from "@/server/modules/catalog";
import { listBySong } from "@/server/modules/posts";
import { query, route } from "@/server/http/route";

export const GET = route<{ id: string }>("user", async (_req, { viewer, params, url }) => ({
  song: await getSong(params.id),
  posts: await listBySong(viewer!, params.id, query(url).cursor, query(url).limit),
}));
