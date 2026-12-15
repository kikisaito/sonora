import { myBadges } from "@/server/modules/badges";
import { route } from "@/server/http/route";

/** Mis insignias: las que tengo, lo que me falta, el catálogo de chapas y las nuevas sin ver. */
export const GET = route("user", async (_req, { viewer }) => myBadges(viewer!));
