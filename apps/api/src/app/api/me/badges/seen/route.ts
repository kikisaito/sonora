import { markBadgesSeen } from "@/server/modules/badges";
import { route } from "@/server/http/route";

/** Ya vi mis insignias nuevas (se cerró el aviso). */
export const POST = route("user", async (_req, { viewer }) => markBadgesSeen(viewer!));
