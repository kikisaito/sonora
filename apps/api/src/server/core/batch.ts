/**
 * Borrado por tandas para las limpiezas del worker.
 *
 * Un `DELETE` de todo lo caducado en una sola sentencia funciona con pocos
 * datos, pero con volumen choca con `statement_timeout` (5 s, `core/db.ts`):
 * fallaría SIEMPRE y la tabla crecería sin límite. Además, una sentencia
 * enorme bloquea filas mucho tiempo y genera un pico de WAL. Aquí cada tanda es
 * una sentencia corta y se repite hasta que no queda nada (o se agota el
 * presupuesto de tiempo: lo que falte se borra en la siguiente ejecución).
 *
 * `step(limit)` borra como mucho `limit` filas y devuelve cuántas borró.
 *
 * Conflictos pasajeros: dos borrados en cascada a la vez (p. ej. la cuenta A y
 * la cuenta B, que se daban me gusta) pueden chocar en los triggers de los
 * contadores (clave foránea que acaba de desaparecer) o en un interbloqueo. La
 * otra transacción ya terminó al fallar esta, así que repetir la tanda funciona
 * (estrés v3.10). Se reintenta unas pocas veces con espera creciente.
 */
const TRANSIENT = new Set(["23503", "40P01", "40001", "55P03"]);
const pgCode = (e: unknown): string | undefined => {
  const c = (e as { cause?: { code?: unknown }; code?: unknown } | null)?.cause?.code ?? (e as { code?: unknown } | null)?.code;
  return typeof c === "string" ? c : undefined;
};

async function withRetry(fn: () => Promise<number>, attempts = 5): Promise<number> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const code = pgCode(e);
      if (i >= attempts || !code || !TRANSIENT.has(code)) throw e;
      await new Promise((r) => setTimeout(r, 40 * 2 ** i + Math.random() * 40));
    }
  }
}
export async function inBatches(
  step: (limit: number) => Promise<number>,
  { batch = 1000, budgetMs = 60_000 }: { batch?: number; budgetMs?: number } = {},
): Promise<number> {
  let total = 0;
  const until = Date.now() + budgetMs;
  for (;;) {
    const n = await withRetry(() => step(batch));
    total += n;
    if (n < batch || Date.now() > until) return total;
  }
}
