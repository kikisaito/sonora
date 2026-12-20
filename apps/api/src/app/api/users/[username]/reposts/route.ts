import { listRepostsByUser } from "@/server/modules/posts";
import { getProfileByUsername } from "@/server/modules/users";
import { query, route } from "@/server/http/route";

/** Pestaña «Reposts» del perfil: solo lo que quien mira puede ver. */
export const GET = route<{ username: string }>("user", async (_req, { viewer, params, url }) => {
  const profile = await getProfileByUsername(viewer!, params.username);
  return listRepostsByUser(viewer!, profile.id, query(url).cursor, query(url).limit);
});
