import { z } from "zod";
import { getPrivacySettings, updatePrivacyPreferences } from "@/server/modules/privacy";
import { readJson, requestMeta, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer }) => getPrivacySettings(viewer!));

export const PUT = route("user", async (req, { viewer }) =>
  updatePrivacyPreferences(viewer!, await readJson(req, z.object({ secondaryEmail: z.boolean().optional(), personalization: z.boolean().optional() })), requestMeta(req)),
);
