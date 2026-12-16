import { z } from "zod";
import { inviteModerator, removeFromTeam, staffTeam } from "@/server/modules/moderation";
import { readJson, route } from "@/server/http/route";

/** Equipo de moderación e invitaciones (solo la cuenta dueña). */
export const GET = route("staff", async (_req, { viewer }) => staffTeam(viewer));

/** Invitar a moderar: { username }. A la persona le llega un aviso para aceptar o rechazar. */
export const POST = route("staff", async (req, { viewer }) => inviteModerator(viewer, (await readJson(req, z.object({ username: z.string() }))).username));

/** Quitar del equipo o retirar la invitación: ?userId= */
export const DELETE = route("staff", async (_req, { viewer, url }) => removeFromTeam(viewer, url.searchParams.get("userId") ?? ""));
