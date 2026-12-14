import { unreadCount } from "@/server/modules/notifications";
import { route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer }) => unreadCount(viewer!));
