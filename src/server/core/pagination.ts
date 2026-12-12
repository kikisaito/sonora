import { AppError } from "./errors";

/**
 * Paginación por cursor (nunca OFFSET): el cursor codifica la última fila
 * vista como (fecha, id), que es el orden de todos los feeds por fecha.
 * El cursor llega del cliente, así que se valida entero (A03).
 */
export interface Cursor {
  createdAt: Date;
  id: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 50;
const MAX_CURSOR_LENGTH = 200;

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCursor(c: Cursor): string {
  return Buffer.from(`${c.createdAt.toISOString()}|${c.id}`).toString("base64url");
}

export function decodeCursor(raw: string | null | undefined): Cursor | null {
  if (!raw) return null;
  const invalid = () => new AppError("VALIDATION", "Cursor inválido");
  if (raw.length > MAX_CURSOR_LENGTH || !/^[A-Za-z0-9_-]+$/.test(raw)) throw invalid();
  const [iso, id, ...rest] = Buffer.from(raw, "base64url").toString().split("|");
  const createdAt = new Date(iso ?? "");
  if (rest.length || !id || !UUID_RE.test(id) || Number.isNaN(createdAt.getTime())) throw invalid();
  return { createdAt, id };
}

export function pageSize(requested?: number): number {
  if (!requested || !Number.isFinite(requested) || requested < 1) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.floor(requested), MAX_PAGE_SIZE);
}

/** Pide `size + 1` filas: si llega la extra, hay página siguiente. */
export function toPage<T extends { createdAt: Date; id: string }>(rows: T[], size: number): Page<T> {
  const items = rows.slice(0, size);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > size && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null,
  };
}
