import { z } from "zod";
import { createArcoRequest, listMyArcoRequests } from "@/server/modules/privacy";
import { readJson, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer }) => ({ items: await listMyArcoRequests(viewer!) }));

export const POST = route("user", async (req, { viewer }) =>
  createArcoRequest(viewer!, await readJson(req, z.object({ right: z.string(), details: z.string() })) as never),
);
