import { z } from "zod";

const audience = {
  visibility: z.enum(["public", "followers", "group", "custom"]).default("public"),
  /** Obligatorio con visibility = "group". */
  audienceGroupId: z.uuid().nullish(),
  /** Obligatorio con visibility = "custom": "include" = solo estas personas; "exclude" = todos excepto. */
  audienceMode: z.enum(["include", "exclude"]).nullish(),
  audienceUserIds: z.array(z.uuid()).max(200).nullish(),
};

function checkAudience(d: { visibility?: string; audienceGroupId?: string | null; audienceMode?: string | null; audienceUserIds?: string[] | null }, ctx: z.RefinementCtx) {
  if (d.visibility === "group" && !d.audienceGroupId) ctx.addIssue({ code: "custom", message: "Elige un grupo" });
  if (d.visibility === "custom") {
    if (!d.audienceMode) ctx.addIssue({ code: "custom", message: "Elige si la lista incluye o excluye personas" });
    if (d.audienceMode === "include" && !d.audienceUserIds?.length) ctx.addIssue({ code: "custom", message: "Elige al menos una persona" });
  }
}

export const createPostSchema = z
  .object({
    provider: z.enum(["deezer", "itunes"]),
    providerTrackId: z.string().min(1).max(64),
    description: z.string().trim().max(280, "Máximo 280 caracteres").nullish(),
    ...audience,
  })
  .superRefine(checkAudience);

/** Al editar solo se puede cambiar el texto y la visibilidad (decisión 3). */
export const editPostSchema = z
  .object({
    description: z.string().trim().max(280, "Máximo 280 caracteres").nullish(),
    ...audience,
    // Sin valor por defecto: si no se envía, la visibilidad no cambia
    visibility: z.enum(["public", "followers", "group", "custom"]).optional(),
  })
  .superRefine(checkAudience);

export type CreatePostInput = z.input<typeof createPostSchema>;
export type EditPostInput = z.input<typeof editPostSchema>;
