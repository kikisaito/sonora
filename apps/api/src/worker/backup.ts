/**
 * Copia de seguridad diaria de la BD (docs/SEGURIDAD.md): pg_dump en formato
 * comprimido, comprobada con pg_restore --list y guardada en el almacenamiento
 * privado (backups/). Se conservan 14 días y siempre al menos 3 copias.
 * Railway solo hace copias automáticas en el plan Pro; esta es la nuestra.
 *
 * Seguridad: la contraseña de la BD va en variables de entorno del proceso
 * (PGPASSWORD…), no en los argumentos (que cualquiera ve en la lista de
 * procesos). La copia se cifra con AES-256-GCM (core/crypto.ts, encryptFile)
 * ANTES de subirla: si alguien lee el almacenamiento, no lee la BD.
 *
 * Restaurar (en una BD vacía): descifrar con
 *   npm run backup:decrypt -w @sonora/api -- <archivo>.dump.enc
 * y después pg_restore --no-owner --dbname=<url> <archivo>.dump
 */
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encryptFile } from "../server/core/crypto";
import { env } from "../server/core/env";
import { deleteBackup, listBackups, storeBackup } from "../server/modules/media";

export const KEEP_DAYS = 14;
export const KEEP_MIN = 3;

/** backups/sonora-20261216T033000Z.dump.enc */
export function backupKey(now = new Date()): string {
  return `backups/sonora-${now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}.dump.enc`;
}

/**
 * Variables de conexión de libpq a partir de DATABASE_URL (así la contraseña
 * no aparece en la línea de comandos de pg_dump).
 */
export function pgEnv(databaseUrl: string): Record<string, string> {
  const u = new URL(databaseUrl);
  const out: Record<string, string> = {
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.replace(/^\//, "")),
  };
  const ssl = u.searchParams.get("sslmode");
  if (ssl) out.PGSSLMODE = ssl;
  return out;
}

/** Qué copias borrar: las de más de KEEP_DAYS días, pero nunca las KEEP_MIN más nuevas. */
export function toPrune(list: { key: string; at: Date }[], now = new Date(), keepDays = KEEP_DAYS, keepMin = KEEP_MIN): string[] {
  const sorted = [...list].sort((a, b) => b.at.getTime() - a.at.getTime());
  const limit = now.getTime() - keepDays * 86_400_000;
  return sorted.slice(keepMin).filter((b) => b.at.getTime() < limit).map((b) => b.key);
}

function run(cmd: string, args: string[], extraEnv: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, ...extraEnv } });
    let err = "";
    p.stderr.on("data", (d) => (err += String(d)).slice(-2000));
    p.on("error", (e) => reject(new Error(`${cmd} no está disponible: ${e.message}`)));
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} terminó con código ${code}: ${err.trim().slice(-500)}`))));
  });
}

export async function backupDatabase(): Promise<{ key: string; bytes: number; pruned: number }> {
  const dir = await mkdtemp(join(tmpdir(), "sonora-backup-"));
  const file = join(dir, "sonora.dump");
  try {
    await run("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", `--file=${file}`], pgEnv(env().DATABASE_URL));
    // Comprobación: el archivo se puede leer (antes de cifrarlo)
    await run("pg_restore", ["--list", file]);
    const body = encryptFile(await readFile(file));
    const key = backupKey();
    await storeBackup(key, body);
    const old = toPrune(await listBackups());
    for (const k of old) await deleteBackup(k);
    return { key, bytes: body.byteLength, pruned: old.length };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Al arrancar el worker: si la copia más nueva tiene más de 23 h, se hace una. */
export async function backupIfStale(): Promise<string> {
  const [latest] = await listBackups();
  if (latest && Date.now() - latest.at.getTime() < 23 * 3_600_000) return `al día (${latest.key})`;
  const r = await backupDatabase();
  return `${r.key} (${(r.bytes / 1024).toFixed(0)} KB)`;
}
