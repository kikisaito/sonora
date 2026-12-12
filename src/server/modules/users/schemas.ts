import { z } from "zod";

/** Versión vigente de los Términos de uso y la Política de privacidad. */
export const TERMS_VERSION = "2026-12";

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,30}$/, "El usuario debe tener 3–30 caracteres: letras, números, _ o .");

export const onboardingSchema = z.object({
  username: usernameSchema,
  genreIds: z.array(z.number().int().positive()).min(3, "Elige al menos 3 géneros").max(10),
  acceptTerms: z.literal(true, { error: "Debes aceptar los Términos y la Política de privacidad" }),
});

export const profileUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(50),
    bio: z.string().trim().max(300).nullable(),
    location: z.string().trim().max(60).nullable(),
    accentColor: z
      .string()
      .toLowerCase()
      .regex(/^#[0-9a-f]{6}$/, "Color inválido")
      .nullable(),
    anthemSongId: z.uuid().nullable(),
    favoriteGenreIds: z.array(z.number().int().positive()).min(1).max(10),
  })
  .partial();

export type OnboardingInput = z.input<typeof onboardingSchema>;
export type ProfileUpdateInput = z.input<typeof profileUpdateSchema>;
