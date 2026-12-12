import { expect } from "vitest";
import { AppError, type ErrorCode } from "@/server/core/errors";

/**
 * La promesa debe fallar con un AppError controlado de uno de los códigos
 * indicados. Un error crudo de Postgres o un INTERNAL cuenta como fallo:
 * significa que una entrada inesperada llegó a la BD sin validar.
 */
export async function expectAppError(p: Promise<unknown>, codes: ErrorCode[]): Promise<AppError> {
  let caught: unknown;
  try {
    await p;
  } catch (e) {
    caught = e;
  }
  expect(caught, "se esperaba un error").toBeDefined();
  const detail = caught instanceof Error ? `${caught.name}: ${caught.message}` : String(caught);
  expect(caught instanceof AppError, `error no controlado → ${detail}`).toBe(true);
  expect(codes, `código inesperado → ${detail}`).toContain((caught as AppError).code);
  return caught as AppError;
}

/** Mide cuánto tarda una función, en milisegundos. */
export async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; result: T }> {
  const t = performance.now();
  const result = await fn();
  return { ms: Math.round(performance.now() - t), result };
}
