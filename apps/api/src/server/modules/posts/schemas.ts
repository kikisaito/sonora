import { z } from "zod";
import { safeText } from "../../core/text";
import { fontSchema } from "../../core/fonts";

const description = safeText(280, { multiline: true, label: "La descripción" }).nullish();

const graphemes = new Intl.Segmenter("es", { granularity: "grapheme" });
/** Un solo emoji (con tono de piel, variantes o uniones ZWJ). */
const sticker = z
  .string()
  .max(16, "Elige un solo emoji")
  .refine((s) => [...graphemes.segment(s)].length === 1 && /^[\p{Extended_Pictographic}\p{Regional_Indicator}][\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200D\uFE0F\u20E3]*$/u.test(s), "Elige un solo emoji");

/** Aspecto de la tarjeta. Todo opcional: por defecto, la tarjeta de vidrio de siempre. */
export const styleSchema = z
  .object({
    theme: z.enum(["glass", "light", "dark", "color"]).default("glass"),
    color: z.string().regex(/^#[0-9a-f]{6}$/i, "Color no válido").transform((c) => c.toLowerCase()).nullish(),
    layout: z.enum(["stack", "overlay", "quote"]).default("stack"),
    textStyle: z.enum(["normal", "headline", "quiet"]).default("normal"),
    font: fontSchema.default("sonora"),
    sticker: sticker.nullish(),
    /** Una insignia que tengas, en lugar del emoji (id de la insignia). */
    badge: z.preprocess(
      (v) => (v && typeof v === "object" && "id" in v ? (v as { id: unknown }).id : v),
      z.string().regex(/^[a-z0-9_-]{1,40}$/, "Insignia no válida").nullish(),
    ),
  })
  .refine((s) => s.theme !== "color" || Boolean(s.color), "Elige un color para la tarjeta")
  .refine((s) => !(s.sticker && s.badge), "Elige un sticker o una insignia, no los dos");
export type StyleInput = z.output<typeof styleSchema>;

/** Milisegundo de la canción completa que suena al inicio de la vista previa (lo marca quien publica eligiendo una línea de la letra). null = sin letra. */
const lyricsOffsetMs = z.number().int("Inicio de la letra no válido").min(-600_000).max(3_600_000).nullish();

const audience = {
  visibility: z.enum(["public", "followers", "group", "custom", "private"]).default("public"),
  /** Obligatorio con visibility = "group". */
  audienceGroupId: z.uuid().nullish(),
  /** Obligatorio con visibility = "custom": "include" = solo estas personas; "exclude" = todos excepto. */
  audienceMode: z.enum(["include", "exclude"]).nullish(),
  audienceUserIds: z.array(z.uuid()).max(200, "Máximo 200 personas por lista").nullish(),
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
    providerTrackId: z.string().regex(/^[0-9]{1,20}$/, "Canción no válida"),
    description,
    style: styleSchema.optional(),
    /** Segundo de la vista previa de 30 s en el que empieza a sonar (0–25). */
    previewStartSec: z.number().int("El inicio debe ser un segundo entero").min(0).max(25, "El inicio puede ser como máximo el segundo 25").default(0),
    /** GIF de GIPHY en lugar de foto o vídeo: solo el id (la URL la resuelve el servidor). */
    gifId: z.string().regex(/^[A-Za-z0-9]{1,40}$/, "GIF no válido").nullish(),
    /**
     * Carrusel (en orden): fotos y vídeos subidos antes con POST /api/posts/media
     * y GIF por su id. Hasta 10: como máximo 8 fotos o GIF y 2 vídeos (la BD lo exige).
     */
    media: z
      .array(
        z.discriminatedUnion("type", [
          z.object({ type: z.literal("upload"), id: z.uuid("Archivo no válido") }),
          z.object({ type: z.literal("gif"), gifId: z.string().regex(/^[A-Za-z0-9]{1,40}$/, "GIF no válido") }),
        ]),
      )
      .max(10, "Como máximo 10 fotos, vídeos o GIF por publicación")
      .refine((m) => new Set(m.map((x) => (x.type === "upload" ? x.id : `g:${x.gifId}`))).size === m.length, "Hay un archivo repetido")
      .optional(),
    lyricsOffsetMs,
    ...audience,
  })
  .superRefine(checkAudience)
  .refine((d) => !(d.media?.length && d.gifId), "Usa la lista de archivos para el GIF");

/** Al editar se puede cambiar el texto, la visibilidad y el estilo; la canción y la foto no (decisión 3). */
export const editPostSchema = z
  .object({
    description,
    style: styleSchema.optional(),
    lyricsOffsetMs,
    ...audience,
    // Sin valor por defecto: si no se envía, la visibilidad no cambia
    visibility: z.enum(["public", "followers", "group", "custom", "private"]).optional(),
  })
  .superRefine(checkAudience);

export type CreatePostInput = z.input<typeof createPostSchema>;
export type EditPostInput = z.input<typeof editPostSchema>;
