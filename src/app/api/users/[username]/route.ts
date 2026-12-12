import { getProfileByUsername } from "@/server/modules/users";
import { route } from "@/server/http/route";

export const GET = route<{ username: string }>("user", async (_req, { viewer, params }) => getProfileByUsername(viewer!, params.username));
