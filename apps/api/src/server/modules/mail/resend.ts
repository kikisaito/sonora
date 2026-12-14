/**
 * Envío por la API HTTPS de Resend (https://resend.com/docs/api-reference/emails/send-email).
 * Como toda llamada a terceros: tiempo límite, tamaño máximo de respuesta y
 * cortacircuitos (tras 5 fallos seguidos no se llama durante 30 s).
 */
import { AppError } from "../../core/errors";
import { securityLog } from "../../core/log";

const ENDPOINT = "https://api.resend.com/emails";
const TIMEOUT_MS = 8000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const FAILURE_THRESHOLD = 5;
const OPEN_MS = 30_000;

const breaker = { failures: 0, openUntil: 0 };

/** Solo para pruebas. */
export function resetResendBreaker(): void {
  breaker.failures = 0;
  breaker.openUntil = 0;
}

export interface ResendMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendWithResend(apiKey: string, msg: ResendMessage): Promise<void> {
  if (Date.now() < breaker.openUntil) throw new AppError("UPSTREAM", "El servicio de correo no está disponible en este momento");
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ from: msg.from, to: [msg.to], subject: msg.subject, html: msg.html, text: msg.text }),
    });
    const body = (await res.text()).slice(0, MAX_RESPONSE_BYTES);
    if (res.status >= 500 || res.status === 429) throw new Error(`HTTP ${res.status}`);
    if (!res.ok) {
      // 4xx: configuración (clave o dominio sin verificar). No es un fallo pasajero.
      securityLog("error", "mail_rejected", { provider: "resend", status: res.status, detail: body.slice(0, 300) });
      throw new AppError("UPSTREAM", "No se pudo enviar el correo");
    }
    breaker.failures = 0;
  } catch (e) {
    if (e instanceof AppError) throw e;
    if (++breaker.failures >= FAILURE_THRESHOLD) {
      breaker.openUntil = Date.now() + OPEN_MS;
      breaker.failures = 0;
    }
    securityLog("error", "mail_failed", { provider: "resend", error: e instanceof Error ? e.message : "desconocido" });
    throw new AppError("UPSTREAM", "No se pudo enviar el correo", undefined, { cause: e });
  }
}
