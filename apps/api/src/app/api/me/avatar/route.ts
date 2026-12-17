import { removeAvatar, setAvatar } from "@/server/modules/users";
import { readImage, route, readForm } from "@/server/http/route";

export const POST = route("user", async (req, { viewer }) => ({
  url: await setAvatar(viewer!, (await readImage(await readForm(req), "image", true))!),
}));

export const DELETE = route("user", async (_req, { viewer }) => {
  await removeAvatar(viewer!);
  return { ok: true };
});
