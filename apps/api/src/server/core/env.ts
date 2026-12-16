import { z } from "zod";

/**
 * Configuración validada al arrancar. Si falta una variable obligatoria,
 * la app falla de inmediato con un mensaje claro en vez de fallar más tarde.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** Dirección pública de esta API (Better Auth, enlaces de los correos). */
  API_URL: z.url(),
  /** Dirección pública de la web: único origen al que se permite llamar a la API (CORS y CSRF). */
  WEB_URL: z.url(),
  DATABASE_URL: z.string().min(1),

  BETTER_AUTH_SECRET: z.string().min(16),
  /**
   * Clave AES-256 (32 bytes en base64) para cifrar datos personales en reposo.
   * Opcional: sin ella se deriva de BETTER_AUTH_SECRET con HKDF (core/crypto.ts).
   */
  DATA_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "DATA_ENCRYPTION_KEY debe ser 32 bytes en base64")
    .optional(),
  /** Clave anterior (rotación): solo se usa para LEER lo cifrado antes de cambiar DATA_ENCRYPTION_KEY. */
  DATA_ENCRYPTION_KEY_PREVIOUS: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "DATA_ENCRYPTION_KEY_PREVIOUS debe ser 32 bytes en base64")
    .optional(),
  /**
   * Clave AES-256 (32 bytes en base64) para cifrar las copias de la BD. Guárdala
   * también FUERA de Railway: sin ella no se puede restaurar una copia. Si falta,
   * se deriva de DATA_ENCRYPTION_KEY (o de BETTER_AUTH_SECRET).
   */
  BACKUP_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "BACKUP_ENCRYPTION_KEY debe ser 32 bytes en base64")
    .optional(),
  /** Secreto compartido con la web (cabecera x-sonora-edge). Con él, la API solo responde a lo que pasa por la web. */
  EDGE_SECRET: z.string().min(32, "EDGE_SECRET debe tener al menos 32 caracteres aleatorios").optional(),
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),

  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  /** "path" (/bucket/clave: RustFS, MinIO, R2) o "virtual" (bucket.servidor: Railway, AWS). */
  S3_URL_STYLE: z.enum(["path", "virtual"]).default("path"),

  /** SMTP (Mailpit en local). Opcional si hay RESEND_API_KEY; el worker no envía correos. */
  SMTP_HOST: z.string().default(""),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().default(""),
  SMTP_PASSWORD: z.string().default(""),
  MAIL_FROM: z.string().min(1),
  /**
   * Clave de la API de Resend (re_…). Si está, los correos salen por HTTPS
   * (api.resend.com) y no por SMTP: Railway bloquea el SMTP salvo en el plan Pro.
   */
  RESEND_API_KEY: z
    .string()
    .regex(/^re_[A-Za-z0-9_]{10,}$/, "RESEND_API_KEY no tiene el formato de Resend (re_…)")
    .optional()
    .or(z.literal("").transform(() => undefined)),

  /** Clave de la API de GIPHY (buscador de GIF). Sin ella, el buscador no aparece. */
  GIPHY_API_KEY: z
    .string()
    .regex(/^[A-Za-z0-9]{16,64}$/, "GIPHY_API_KEY no tiene el formato de GIPHY")
    .optional()
    .or(z.literal("").transform(() => undefined)),

  /** Comprobar contraseñas filtradas (Have I Been Pwned). Por defecto: on en producción. */
  PASSWORD_BREACH_CHECK: z.enum(["on", "off"]).optional(),

  /** "preview": nuestro reproductor; "embed": reproductores oficiales (docs/PROVEEDORES.md). */
  PLAYER_MODE: z.enum(["preview", "embed"]).default("preview"),
  /** Interruptor de las letras (LRCLIB): "false" las apaga al instante en toda la app (p. ej., ante un reclamo de derechos de autor). */
  LYRICS_ENABLED: z.enum(["true", "false"]).default("true"),
});

export type Env = z.infer<typeof schema>;

/** Valores de ejemplo de .env.example que jamás deben llegar a producción. */
const PLACEHOLDERS = ["cambia-esto", "sonora-dev-secret", "changeme", "secret"];

/**
 * Reglas extra para producción (OWASP A02/A05). Devuelve la lista de
 * problemas; vacía = configuración aceptable.
 */
export function checkProductionEnv(e: Partial<Record<keyof Env, string | number>>): string[] {
  if (e.NODE_ENV !== "production") return [];
  const problems: string[] = [];
  const secret = String(e.BETTER_AUTH_SECRET ?? "");
  if (secret.length < 32) problems.push("BETTER_AUTH_SECRET debe tener al menos 32 caracteres aleatorios");
  if (PLACEHOLDERS.some((p) => secret.toLowerCase().includes(p))) problems.push("BETTER_AUTH_SECRET es un valor de ejemplo");
  if (!String(e.API_URL ?? "").startsWith("https://")) problems.push("API_URL debe usar https://");
  if (!String(e.WEB_URL ?? "").startsWith("https://")) problems.push("WEB_URL debe usar https://");
  if (e.S3_ENDPOINT && !String(e.S3_ENDPOINT).startsWith("https://")) problems.push("S3_ENDPOINT debe usar https://");
  if (PLACEHOLDERS.some((p) => String(e.S3_SECRET_KEY ?? "").includes(p))) problems.push("S3_SECRET_KEY es un valor de ejemplo");
  if (/sslmode=disable/.test(String(e.DATABASE_URL ?? ""))) problems.push("DATABASE_URL no debe desactivar SSL en producción");
  if (!e.RESEND_API_KEY && /^(localhost|127\.)/.test(String(e.SMTP_HOST ?? ""))) problems.push("SMTP_HOST apunta a un servidor local");
  return problems;
}

/**
 * Lo que conviene configurar en producción pero todavía no se exige (exigirlo
 * tumbaría la API hasta que se pongan las variables). Se avisa al arrancar.
 */
export function productionWarnings(e: Partial<Record<keyof Env, string | number | undefined>>): string[] {
  if (e.NODE_ENV !== "production") return [];
  const w: string[] = [];
  if (!e.EDGE_SECRET) w.push("EDGE_SECRET no está configurado: la API responde también a quien la llame directamente (sin pasar por la web)");
  if (!e.DATA_ENCRYPTION_KEY) w.push("DATA_ENCRYPTION_KEY no está configurada: el cifrado de datos personales depende de BETTER_AUTH_SECRET");
  if (!e.BACKUP_ENCRYPTION_KEY) w.push("BACKUP_ENCRYPTION_KEY no está configurada: las copias se cifran con una clave derivada de los secretos de la app");
  return w;
}

let cached: Env | undefined;

/** Solo para pruebas: vuelve a leer process.env en la siguiente llamada. */
export function resetEnvCache(): void {
  cached = undefined;
}

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
      throw new Error(`Configuración inválida. Revisa tu archivo .env:\n${issues}`);
    }
    const problems = checkProductionEnv(parsed.data);
    if (problems.length) throw new Error(`Configuración insegura para producción:\n  - ${problems.join("\n  - ")}`);
    // Una línea JSON por aviso (sin valores de secretos), como securityLog
    for (const message of productionWarnings(parsed.data)) console.warn(JSON.stringify({ level: "warn", event: "insecure_config", message }));
    cached = parsed.data;
  }
  return cached;
}
