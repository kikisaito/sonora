import { z } from "zod";
import { fontSchema } from "../../core/fonts";
import { safeText } from "../../core/text";
import { PRIVACY_DOCS_VERSION } from "../privacy";

/** Versión vigente de los Términos de uso y el Aviso de privacidad (la fija el módulo privacy). */
export const TERMS_VERSION = PRIVACY_DOCS_VERSION;

export const usernameSchema = z
  .string()
  .max(60, "El usuario debe tener 3–30 caracteres")
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,30}$/, "El usuario debe tener 3–30 caracteres: letras, números, _ o .");

export const onboardingSchema = z.object({
  username: usernameSchema,
  genreIds: z.array(z.number().int().positive().max(32767)).min(3, "Elige al menos 3 géneros").max(10, "Elige como máximo 10 géneros"),
  // Consentimiento expreso: casillas separadas y nunca premarcadas (LFPDPPP)
  acceptTerms: z.literal(true, { error: "Debes aceptar los Términos de uso y el Aviso de privacidad" }),
  ageConfirmed: z.literal(true, { error: "Debes confirmar que tienes 18 años o más" }),
  /** Finalidad secundaria opcional: novedades por correo. */
  secondaryEmail: z.boolean().default(false),
});

export const profileUpdateSchema = z
  .object({
    displayName: safeText(50, { min: 1, label: "El nombre" }),
    bio: safeText(300, { multiline: true, label: "La biografía" }).nullable(),
    location: safeText(60, { label: "La ubicación" }).nullable(),
    accentColor: z
      .string()
      .toLowerCase()
      .regex(/^#[0-9a-f]{6}$/, "Color inválido")
      .nullable(),
    nameFont: fontSchema,
    anthemSongId: z.uuid().nullable(),
    favoriteGenreIds: z.array(z.number().int().positive().max(32767)).min(1).max(10),
  })
  .partial();

export type OnboardingInput = z.input<typeof onboardingSchema>;
export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;
