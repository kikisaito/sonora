import { z } from "zod";
import * as mod from "@/server/modules/moderation";
import { readJson, route } from "@/server/http/route";

const id = z.uuid();
const common = { reportId: id.nullish(), note: z.string().max(500).nullish() };

/** Todas las acciones del staff en un solo endpoint (cada una con su validación). */
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("hide_post"), postId: id, ...common }),
  z.object({ action: z.literal("unhide_post"), postId: id, ...common }),
  z.object({ action: z.literal("delete_post"), postId: id, ...common }),
  z.object({ action: z.literal("suspend_user"), userId: id, ...common }),
  z.object({ action: z.literal("reactivate_user"), userId: id, ...common }),
  z.object({ action: z.literal("change_role"), userId: id, role: z.enum(["user", "admin", "dev"]), ...common }),
  z.object({ action: z.literal("resolve_report"), reportId: id, note: common.note }),
  z.object({ action: z.literal("dismiss_report"), reportId: id, note: common.note }),
  z.object({ action: z.literal("merge_songs"), fromId: id, intoId: id, note: common.note }),
  z.object({ action: z.literal("merge_artists"), fromId: id, intoId: id, note: common.note }),
]);

export const POST = route("staff", async (req, { viewer }) => {
  const a = await readJson(req, action);
  const v = viewer!;
  switch (a.action) {
    case "hide_post": await mod.hidePost(v, a.postId, a); break;
    case "unhide_post": await mod.unhidePost(v, a.postId, a); break;
    case "delete_post": await mod.deletePostAsStaff(v, a.postId, a); break;
    case "suspend_user": await mod.suspendUser(v, a.userId, a); break;
    case "reactivate_user": await mod.reactivateUser(v, a.userId, a); break;
    case "change_role": await mod.changeRole(v, a.userId, a.role, a); break;
    case "resolve_report": await mod.resolveReport(v, a.reportId, a); break;
    case "dismiss_report": await mod.dismissReport(v, a.reportId, a); break;
    case "merge_songs": await mod.mergeSongs(v, a.fromId, a.intoId, a); break;
    case "merge_artists": await mod.mergeArtists(v, a.fromId, a.intoId, a); break;
  }
  return { ok: true };
});
