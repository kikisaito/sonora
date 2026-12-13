import { getSpace } from "@/server/modules/space";
import { route } from "@/server/http/route";

export const GET = route<{ username: string }>("user", (_req, { viewer, params }) => getSpace(viewer!, params.username));
