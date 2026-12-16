/**
 * Descifra una copia de la BD (backups/sonora-<fecha>.dump.enc) para poder
 * restaurarla con pg_restore. Usa BACKUP_ENCRYPTION_KEY (o la clave derivada,
 * igual que el worker), así que necesita las mismas variables que producción.
 *
 *   npm run backup:decrypt -w @sonora/api -- C:/ruta/sonora-20261216T033000Z.dump.enc
 *
 * Deja al lado el archivo .dump descifrado. Bórralo cuando termines: contiene
 * toda la base de datos.
 */
import { readFile, writeFile } from "node:fs/promises";
import { decryptFile } from "../src/server/core/crypto";

const input = process.argv[2];
if (!input || !input.endsWith(".dump.enc")) {
  console.error("Uso: npm run backup:decrypt -w @sonora/api -- <archivo>.dump.enc");
  process.exit(1);
}
const output = input.replace(/\.enc$/, "");
const plain = decryptFile(await readFile(input));
await writeFile(output, plain, { mode: 0o600 });
console.log(`Descifrada: ${output} (${(plain.length / 1024).toFixed(0)} KB). Restaurar: pg_restore --no-owner --dbname=<url de una BD vacía> "${output}"`);
