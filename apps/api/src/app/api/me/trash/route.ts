import { listTrash } from "@/server/modules/posts";
import { route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer }) => ({ items: await listTrash(viewer!) }));
