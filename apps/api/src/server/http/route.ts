/**
 * Envoltorio común de TODAS las rutas de la API (src/app/api/**).
 * Ninguna ruta puede olvidarse de:
 * - obtener la sesión y exigir el nivel de acceso de la ruta;
 * - comprobar el origen en peticiones que cambian datos (CSRF);
 * - convertir los errores en respuestas seguras (toHttpError);
 * - no cachear respuestas con datos personales.
 */
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { env } from "../core/env";
import { AppError, toHttpError } from "../core/errors";
import { validate } from "../core/validate";
import { requireStaff, requireViewer, type Viewer } from "../core/viewer";
import { clientIp } from "../core/ip-guard";
import { getViewer } from "../modules/auth";
import type { RequestMeta } from "../modules/privacy";

export type Access =
  | "public" //  sin sesión (salud, géneros)
  | "session-optional" // con o sin sesión: viewer puede ser null
  | "session" // con sesión aunque no haya terminado el onboarding
  | "user" //    sesión + onboarding completo
  | "staff"; //  admin o dev con MFA

export interface RouteContext<P extends Record<string, string>> {
  viewer: Viewer | null;
  params: P;
  url: URL;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const JSON_HEADERS = { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" };

/**
 * El navegador envía Origin en las peticiones que cambian datos; solo se
 * aceptan las que vienen de la web de Sonora (CSRF). CORS (src/proxy.ts)
 * impide además que otra web lea las respuestas.
 */
function assertSameOrigin(req: Request): void {
  if (SAFE_METHODS.has(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin || origin !== new URL(env().WEB_URL).origin) {
    throw new AppError("FORBIDDEN", "Origen no permitido");
  }
}

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data ?? { ok: true }), { status, headers: { ...JSON_HEADERS, ...extra } });
}

export function route<P extends Record<string, string> = Record<string, never>>(
  access: Access,
  fn: (req: Request, ctx: RouteContext<P>) => Promise<unknown>,
) {
  return async (req: Request, segment?: { params?: Promise<P> }): Promise<Response> => {
    try {
      assertSameOrigin(req);
      const session = access === "public" ? null : await getViewer(req.headers);
      // "session-optional": se pasa la sesión si la hay, sin exigirla
      let viewer: Viewer | null = session;
      if (access === "session" && !session) throw new AppError("UNAUTHENTICATED", "Inicia sesión para continuar");
      if (access === "user") viewer = requireViewer(session);
      if (access === "staff") viewer = requireStaff(session);
      const params = ((await segment?.params) ?? {}) as P;
      const result = await fn(req, { viewer, params, url: new URL(req.url) });
      if (result instanceof Response) return result;
      return json(result, req.method === "POST" ? 201 : 200);
    } catch (err) {
      // Los errores internos de Next (p. ej. "esta ruta es dinámica" al
      // precompilar) deben seguir su camino: no son errores de la app.
      unstable_rethrow(err);
      const { status, body } = toHttpError(err);
      const extra: Record<string, string> = status === 429 || status === 503 ? { "retry-after": "30" } : {};
      return json(body, status, extra);
    }
  };
}

/** IP y navegador de la petición, para la trazabilidad del consentimiento (LFPDPPP). */
export function requestMeta(req: Request): RequestMeta {
  const ip = clientIp(req.headers);
  return { ip: ip && ip !== "unknown" ? ip : null, userAgent: req.headers.get("user-agent") };
}

/** Lee y valida un cuerpo JSON (el proxy ya limita el tamaño a 1 MB). */
export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw new AppError("VALIDATION", "El cuerpo de la petición no es JSON válido");
  }
  return validate(schema, data);
}

/**
 * Lee un formulario multipart. Un cuerpo que no es multipart o viene mal
 * formado hace que `req.formData()` lance un TypeError que acababa en 500
 * (barrido HTTP v3.6): aquí sale como error de validación (422).
 */
export async function readForm(req: Request): Promise<FormData> {
  try {
    return await req.formData();
  } catch {
    throw new AppError("VALIDATION", "Envía el archivo como formulario (multipart/form-data)");
  }
}

/** Lee un archivo de un multipart comprobando su tamaño antes de cargarlo en memoria. */
export async function readFile(form: FormData, field: string, maxBytes: number, tooBig: string): Promise<Buffer> {
  const file = form.get(field);
  if (!file || typeof file === "string" || file.size === 0) throw new AppError("VALIDATION", "Falta el archivo");
  if (file.size > maxBytes) throw new AppError("VALIDATION", tooBig);
  return Buffer.from(await file.arrayBuffer());
}

export async function readImage(form: FormData, field: string, required: boolean): Promise<Buffer | null> {
  const file = form.get(field);
  if (!file || typeof file === "string" || file.size === 0) {
    if (required) throw new AppError("VALIDATION", "Falta la imagen");
    return null;
  }
  if (file.size > 10 * 1024 * 1024) throw new AppError("VALIDATION", "La imagen debe pesar menos de 10 MB");
  return Buffer.from(await file.arrayBuffer());
}

/** Parámetros de consulta comunes. */
export function query(url: URL) {
  const limit = Number(url.searchParams.get("limit") ?? "") || undefined;
  return { cursor: url.searchParams.get("cursor"), limit, get: (k: string) => url.searchParams.get(k) };
}
