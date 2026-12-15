import { myBadges } from "@/server/modules/badges";
import { route } from "@/server/http/route";

/** Mis insignias: las que tengo y lo que me falta para las demás. */
export const GET = route("user", async (_req, { viewer }) => ({ badges: await myBadges(viewer!) }));
