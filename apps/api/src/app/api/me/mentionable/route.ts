import { listMentionable } from "@/server/modules/social";
import { route } from "@/server/http/route";

/** Personas que puedo mencionar (nos seguimos mutuamente): ?q= inicio del @usuario o del nombre. */
export const GET = route("user", async (_req, { viewer, url }) => ({ users: await listMentionable(viewer!, url.searchParams.get("q")) }));
