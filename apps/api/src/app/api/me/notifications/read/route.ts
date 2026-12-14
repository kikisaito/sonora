import { markAllRead } from "@/server/modules/notifications";
import { route } from "@/server/http/route";

export const POST = route("user", async (_req, { viewer }) => markAllRead(viewer!));
