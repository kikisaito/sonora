import { z } from "zod";
import { grantedBadgesOf, setGrantedBadge } from "@/server/modules/badges";
import { readJson, route } from "@/server/http/route";

/** Insignias otorgadas de una persona (?username=): solo la cuenta dueña. */
export const GET = route("staff", async (_req, { viewer, url }) => grantedBadgesOf(viewer, url.searchParams.get("username") ?? ""));

/** Dar o quitar una insignia: { username, badge, granted }. */
export const POST = route("staff", async (req, { viewer }) =>
  setGrantedBadge(viewer, await readJson(req, z.object({ username: z.string(), badge: z.string(), granted: z.boolean() })) as never),
);
