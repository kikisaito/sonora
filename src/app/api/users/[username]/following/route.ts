import { listFollowing } from "@/server/modules/social";
import { getProfileByUsername } from "@/server/modules/users";
import { query, route } from "@/server/http/route";

export const GET = route<{ username: string }>("user", async (_req, { viewer, params, url }) => {
  const profile = await getProfileByUsername(viewer!, params.username);
  return listFollowing(viewer!, profile.id, query(url).cursor, query(url).limit);
});
