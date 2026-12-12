import type { z } from "zod";
import { AppError } from "./errors";

/** Valida la entrada con Zod. Si falla, lanza AppError VALIDATION con el primer mensaje. */
export function validate<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const r = schema.safeParse(input);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new AppError("VALIDATION", first?.message ?? "Datos inválidos", r.error.issues);
  }
  return r.data;
}
