import { getArtist } from "@/server/modules/catalog";
import { listByArtist } from "@/server/modules/posts";
import { query, route } from "@/server/http/route";

export const GET = route<{ id: string }>("user", async (_req, { viewer, params, url }) => ({
  artist: await getArtist(params.id),
  posts: await listByArtist(viewer!, params.id, query(url).cursor, query(url).limit),
}));
