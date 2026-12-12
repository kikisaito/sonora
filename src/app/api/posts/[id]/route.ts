import { z } from "zod";
import { deletePost, editPost, getPost } from "@/server/modules/posts";
import { readJson, route } from "@/server/http/route";

export const GET = route<{ id: string }>("user", async (_req, { viewer, params }) => getPost(viewer!, params.id));

export const PATCH = route<{ id: string }>("user", async (req, { viewer, params }) =>
  editPost(viewer!, params.id, (await readJson(req, z.record(z.string(), z.unknown()))) as never),
);

export const DELETE = route<{ id: string }>("user", async (_req, { viewer, params }) => {
  await deletePost(viewer!, params.id);
  return { ok: true };
});
