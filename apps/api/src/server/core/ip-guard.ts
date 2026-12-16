import { edgeVerified } from "./edge-guard";
/**
 * Primera barrera anti-DoS en la capa de aplicación (L7). Se ejecuta en el
 * proxy de Next.js ANTES de cualquier ruta, solo en memoria: rechazar una
 * petición cuesta microsegundos y nunca toca la base de datos.
 *
 * - Cubo de fichas (token bucket) por IP: permite ráfagas normales y corta
 *   las inundaciones con 429 + Retry-After.
 * - Reglas más estrictas para las rutas de login (fuerza bruta).
 * - Cubo global del proceso: si llegan demasiadas peticiones en total
 *   (muchas IPs a la vez), responde 503 en vez de colapsar.
 * - Tabla acotada (LRU): rotar millones de IPs no agota la memoria.
 * - IPv6 se agrupa por /64 (un atacante suele tener un /64 entero).
 *
 * No sustituye a una CDN/WAF: un ataque volumétrico (L3/L4) satura la red
 * antes de llegar aquí. Ver docs/SEGURIDAD.md §7.
 */

export interface GuardDecision {
  ok: boolean;
  status?: 429 | 503;
  retryAfterSec?: number;
}

interface Rule {
  /** Peticiones que se pueden hacer de golpe. */
  burst: number;
  /** Fichas que se recuperan por segundo (ritmo sostenido). */
  perSec: number;
}

export interface GuardOptions {
  maxEntries?: number;
  /** Límite global del proceso (todas las IPs). */
  globalBurst?: number;
  globalPerSec?: number;
}

/** Reglas por prefijo de ruta; gana el primer prefijo que coincide. */
const RULES: [prefix: string, rule: Rule][] = [
  ["/api/auth/sign-in", { burst: 10, perSec: 0.2 }],
  ["/api/auth/two-factor/verify", { burst: 10, perSec: 0.2 }],
  ["/api/auth/sign-up", { burst: 5, perSec: 0.05 }],
  ["/api/auth/request-password-reset", { burst: 3, perSec: 0.02 }],
  ["/api/auth/forget-password", { burst: 3, perSec: 0.02 }],
  ["/api/auth", { burst: 30, perSec: 1 }],
  ["/api", { burst: 120, perSec: 10 }],
];
/** Páginas y demás. */
const DEFAULT_RULE: Rule = { burst: 200, perSec: 20 };

interface Bucket {
  tokens: number;
  updatedAt: number;
}

function ruleFor(path: string): { name: string; rule: Rule } {
  for (const [prefix, rule] of RULES) if (path.startsWith(prefix)) return { name: prefix, rule };
  return { name: "*", rule: DEFAULT_RULE };
}

/** Normaliza la IP: IPv6 agrupada por /64, IPv4 tal cual. */
export function ipKey(ip: string): string {
  const clean = ip.trim().toLowerCase().replace(/^::ffff:/, "");
  if (!clean.includes(":")) return clean;
  // Expande "::" lo justo para quedarnos con los 4 primeros grupos (/64)
  const [head = "", tail = ""] = clean.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = clean.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return `${groups.slice(0, 4).map((g) => g || "0").join(":")}::/64`;
}

function take(b: Bucket, rule: Rule, now: number): number {
  const elapsed = Math.max(0, now - b.updatedAt) / 1000;
  b.tokens = Math.min(rule.burst, b.tokens + elapsed * rule.perSec);
  b.updatedAt = now;
  if (b.tokens >= 1) {
    b.tokens -= 1;
    return 0;
  }
  return Math.ceil((1 - b.tokens) / rule.perSec); // segundos hasta la siguiente ficha
}

export function createIpGuard(opts: GuardOptions = {}) {
  const maxEntries = opts.maxEntries ?? 100_000;
  const globalRule: Rule = { burst: opts.globalBurst ?? 5_000, perSec: opts.globalPerSec ?? 1_500 };
  const buckets = new Map<string, Bucket>();
  const global: Bucket = { tokens: globalRule.burst, updatedAt: 0 };

  return {
    check(ip: string, path: string, now: number = Date.now()): GuardDecision {
      // 1) Límite global del proceso: protege CPU y memoria frente a muchas IPs
      const globalWait = take(global, globalRule, now);
      if (globalWait > 0) return { ok: false, status: 503, retryAfterSec: Math.max(1, globalWait) };

      // 2) Límite por IP y tipo de ruta
      const { name, rule } = ruleFor(path);
      const key = `${name}|${ipKey(ip)}`;
      let b = buckets.get(key);
      if (b) {
        buckets.delete(key); // LRU: se reinserta al final
      } else {
        b = { tokens: rule.burst, updatedAt: now };
        if (buckets.size >= maxEntries) buckets.delete(buckets.keys().next().value!); // expulsa el más antiguo
      }
      buckets.set(key, b);
      const wait = take(b, rule, now);
      return wait > 0 ? { ok: false, status: 429, retryAfterSec: wait } : { ok: true };
    },
    size: () => buckets.size,
  };
}

/**
 * Cabeceras de las que sale la IP del cliente, en orden (CLIENT_IP_HEADER, separadas por comas).
 * Por defecto, el despliegue Vercel → Railway:
 * - x-vercel-forwarded-for: la IP real del visitante; Vercel la pone y no deja que el cliente la invente.
 * - x-real-ip: la pone Railway con quien se conecta a él (sirve si se llama a la API sin pasar por Vercel).
 */
export const DEFAULT_CLIENT_IP_HEADERS = "x-vercel-forwarded-for,x-real-ip";

export function clientIpHeaders(value = process.env.CLIENT_IP_HEADER || DEFAULT_CLIENT_IP_HEADERS): string[] {
  return value.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
}

const IP_RE = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:.]{2,45})$/i;

/**
 * IP del cliente: la primera cabecera de confianza que traiga una IP válida.
 * En x-forwarded-for se usa la ÚLTIMA entrada (la añade el proxy; las
 * anteriores las puede inventar el cliente); en las demás, la primera.
 *
 * Con EDGE_SECRET, las cabeceras que pone Vercel (x-vercel-forwarded-for,
 * x-forwarded-for) solo cuentan si la petición trae el secreto del borde: quien
 * llame directo a Railway podría inventarlas para saltarse los límites por IP.
 * Sin el secreto válido se usa x-real-ip, que pone Railway con quien conecta.
 */
export function clientIp(headers: Headers, headerNames: string | string[] = clientIpHeaders()): string {
  const trustForwarded = edgeVerified(headers);
  for (const name of Array.isArray(headerNames) ? headerNames : clientIpHeaders(headerNames)) {
    if (!trustForwarded && (name.toLowerCase() === "x-vercel-forwarded-for" || name.toLowerCase() === "x-forwarded-for")) continue;
    const raw = headers.get(name);
    if (!raw) continue;
    const parts = raw.split(",").map((s) => s.trim()).filter(Boolean);
    const ip = name.toLowerCase() === "x-forwarded-for" ? parts.at(-1) : parts[0];
    if (ip && IP_RE.test(ip)) return ip;
  }
  return "unknown";
}

/** Instancia del proceso. */
export const ipGuard = createIpGuard();
