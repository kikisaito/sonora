import { z } from "zod";
import { respondStaffInvitation } from "@/server/modules/moderation";
import { readJson, route } from "@/server/http/route";

/** Responder a mi invitación a moderar: { accept: true | false }. */
export const POST = route("user", async (req, { viewer }) => respondStaffInvitation(viewer!, (await readJson(req, z.object({ accept: z.boolean() }))).accept));
