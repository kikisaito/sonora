import { z } from "zod";
import { addComment, listComments } from "@/server/modules/comments";
import { query, readJson, route } from "@/server/http/route";

export const GET = route<{ id: string }>("user", async (_req, { viewer, params, url }) => listComments(viewer!, params.id, query(url).cursor, query(url).limit));

export const POST = route<{ id: string }>("user", async (req, { viewer, params }) =>
  addComment(viewer!, params.id, await readJson(req, z.object({ body: z.string().optional(), gifId: z.string().nullish(), parentId: z.string().nullish() }))),
);
