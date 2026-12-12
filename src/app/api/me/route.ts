import { z } from "zod";
import { deactivateAccount, getMyAccount, updateProfile } from "@/server/modules/users";
import { readJson, route } from "@/server/http/route";

export const GET = route("session", async (_req, { viewer }) => getMyAccount(viewer!));

export const PATCH = route("user", async (req, { viewer }) => {
  await updateProfile(viewer!, await readJson(req, z.record(z.string(), z.unknown())));
  return getMyAccount(viewer!);
});

/** "Borrar cuenta": se puede recuperar durante 30 días. */
export const DELETE = route("user", async (_req, { viewer }) => {
  await deactivateAccount(viewer!);
  return { ok: true };
});
