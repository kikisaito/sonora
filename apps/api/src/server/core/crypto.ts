import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "./env";

/**
 * Cifrado de datos personales en reposo (LFPDPPP; material de Seguridad
 * Informática): AES-256-GCM, que cifra y además detecta cualquier alteración.
 *
 * Formato guardado: "v1:" + base64(iv[12] | tag[16] | texto cifrado).
 * La clave es DATA_ENCRYPTION_KEY o, si no está, una derivada de
 * BETTER_AUTH_SECRET con HKDF-SHA256 (una clave distinta para cada uso).
 */
const VERSION = "v1";
let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;
  const e = env();
  cachedKey = e.DATA_ENCRYPTION_KEY
    ? Buffer.from(e.DATA_ENCRYPTION_KEY, "base64")
    : Buffer.from(hkdfSync("sha256", e.BETTER_AUTH_SECRET, "sonora-pii-v1", "aes-256-gcm datos personales", 32));
  return cachedKey;
}

/** Para pruebas que cambian la configuración. */
export function resetCryptoKeyCache(): void {
  cachedKey = null;
}

export function encryptText(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `${VERSION}:${Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64")}`;
}

/** Devuelve null si el texto no tiene el formato esperado o fue alterado. */
export function decryptText(stored: string | null | undefined): string | null {
  if (!stored?.startsWith(`${VERSION}:`)) return null;
  try {
    const raw = Buffer.from(stored.slice(VERSION.length + 1), "base64");
    if (raw.length < 28) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
