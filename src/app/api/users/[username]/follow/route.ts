import { follow, unfollow } from "@/server/modules/social";
import { getProfileByUsername } from "@/server/modules/users";
import { route } from "@/server/http/route";

export const POST = route<{ username: string }>("user", async (_req, { viewer, params }) => {
  const profile = await getProfileByUsername(viewer!, params.username);
  return { status: await follow(viewer!, profile.id) };
});

export const DELETE = route<{ username: string }>("user", async (_req, { viewer, params }) => {
  const profile = await getProfileByUsername(viewer!, params.username);
  await unfollow(viewer!, profile.id);
  return { ok: true };
});
