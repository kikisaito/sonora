import { z } from "zod";
import { changeUsername, isUsernameAvailable } from "@/server/modules/users";
import { query, readJson, route } from "@/server/http/route";

export const GET = route("session", async (_req, { viewer, url }) => ({
  available: await isUsernameAvailable(query(url).get("u") ?? "", viewer!.id),
}));

export const PUT = route("user", async (req, { viewer }) => {
  const { username } = await readJson(req, z.object({ username: z.string() }));
  await changeUsername(viewer!, username);
  return { ok: true };
});
