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
let cachedKeys: Buffer[] | null = null;

/**
 * Claves para LEER, en orden: la actual (DATA_ENCRYPTION_KEY o la derivada),
 * la anterior (DATA_ENCRYPTION_KEY_PREVIOUS) y, si hay clave propia, la
 * derivada de BETTER_AUTH_SECRET. Así se puede poner o cambiar la clave sin
 * perder lo ya cifrado (rotación). Se cifra siempre con la primera.
 */
function keys(): Buffer[] {
  if (cachedKeys) return cachedKeys;
  const e = env();
  const derived = Buffer.from(hkdfSync("sha256", e.BETTER_AUTH_SECRET, "sonora-pii-v1", "aes-256-gcm datos personales", 32));
  const list = [e.DATA_ENCRYPTION_KEY ? Buffer.from(e.DATA_ENCRYPTION_KEY, "base64") : derived];
  if (e.DATA_ENCRYPTION_KEY_PREVIOUS) list.push(Buffer.from(e.DATA_ENCRYPTION_KEY_PREVIOUS, "base64"));
  if (e.DATA_ENCRYPTION_KEY) list.push(derived);
  cachedKeys = list;
  return list;
}

function key(): Buffer {
  return keys()[0]!;
}

/** Para pruebas que cambian la configuración. */
export function resetCryptoKeyCache(): void {
  cachedKeys = null;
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
    // GCM detecta la clave equivocada: se prueba cada clave de lectura
    for (const k of keys()) {
      try {
        const decipher = createDecipheriv("aes-256-gcm", k, raw.subarray(0, 12));
        decipher.setAuthTag(raw.subarray(12, 28));
        return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
      } catch {
        // siguiente clave
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Cifrado de archivos grandes (las copias de la BD) con AES-256-GCM.
 * Formato: "SONORABK1" + iv[12] + tag[16] + datos cifrados.
 */
const FILE_MAGIC = Buffer.from("SONORABK1");

export function backupKey(): Buffer {
  const e = env();
  if (e.BACKUP_ENCRYPTION_KEY) return Buffer.from(e.BACKUP_ENCRYPTION_KEY, "base64");
  return Buffer.from(hkdfSync("sha256", key(), "sonora-backup-v1", "aes-256-gcm copias de la bd", 32));
}

export function encryptFile(plain: Buffer, k: Buffer = backupKey()): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([FILE_MAGIC, iv, cipher.getAuthTag(), enc]);
}

/** Lanza un error si el archivo no es una copia cifrada o la clave no coincide. */
export function decryptFile(data: Buffer, k: Buffer = backupKey()): Buffer {
  if (data.length < FILE_MAGIC.length + 28 || !data.subarray(0, FILE_MAGIC.length).equals(FILE_MAGIC)) throw new Error("No es una copia cifrada de Sonora");
  const o = FILE_MAGIC.length;
  const decipher = createDecipheriv("aes-256-gcm", k, data.subarray(o, o + 12));
  decipher.setAuthTag(data.subarray(o + 12, o + 28));
  return Buffer.concat([decipher.update(data.subarray(o + 28)), decipher.final()]);
}
