import { removeBanner, setBanner } from "@/server/modules/users";
import { readImage, route, readForm } from "@/server/http/route";

export const POST = route("user", async (req, { viewer }) => ({
  url: await setBanner(viewer!, (await readImage(await readForm(req), "image", true))!),
}));

export const DELETE = route("user", async (_req, { viewer }) => {
  await removeBanner(viewer!);
  return { ok: true };
});
