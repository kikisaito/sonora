/**
 * Tareas en segundo plano (docs/BACKEND.md §2, worker). Cada tarea es una
 * función normal: el worker la programa con pg-boss y las pruebas la llaman
 * directamente.
 */
import { purgeRateLimits } from "../server/core/rate-limit";
import { purgeExpiredAuthData, purgeStaleUnverifiedUsers } from "../server/modules/auth";
import { checkAvailability } from "../server/modules/catalog";
import { purgeFeedData } from "../server/modules/feed";
import { processStorageDeletions } from "../server/modules/media";
import { maintainPlayPartitions } from "../server/modules/playback";
import { computePostColors, purgeDeletedPosts, purgeOrphanPostMedia } from "../server/modules/posts";
import { processRecoQueue } from "../server/modules/reco";
import { purgeDeactivatedAccounts, purgeExpiredUsernameReservations } from "../server/modules/users";
import { purgeExpiredStatuses, purgeOrphanMedia } from "../server/modules/space";
import { purgeOldNotifications } from "../server/modules/notifications";
import { awardRecentActivity } from "../server/modules/badges";
import { backupDatabase } from "./backup";

export interface JobDefinition {
  name: string;
  /** Expresión cron en UTC. */
  cron: string;
  description: string;
  run: () => Promise<Record<string, number>>;
}

export const JOBS: JobDefinition[] = [
  {
    name: "reco-recompute",
    cron: "*/5 * * * *",
    description: "Recalcula afinidades, usuarios parecidos y sugerencias de los usuarios con actividad nueva",
    run: async () => {
      let processed = 0;
      for (let i = 0; i < 10; i++) {
        const n = await processRecoQueue(100);
        processed += n;
        if (n < 100) break;
      }
      return { processed };
    },
  },
  {
    name: "post-colors",
    cron: "*/5 * * * *",
    description: "Calcula el color de las portadas nuevas (filtro por color de Explorar) y reintenta las que fallaron hace más de un día",
    run: async () => {
      let processed = 0;
      for (let i = 0; i < 5; i++) {
        const n = await computePostColors(40);
        processed += n;
        if (n < 40) break;
      }
      return { processed };
    },
  },
  {
    name: "db-backup",
    cron: "30 3 * * *",
    description: "Copia de seguridad de la BD (pg_dump) en el almacenamiento privado; se conservan 14 días",
    run: async () => {
      const r = await backupDatabase();
      return { bytes: r.bytes, pruned: r.pruned };
    },
  },
  {
    name: "badges-award",
    cron: "*/10 * * * *",
    description: "Da las insignias que dependen de otras personas (me gusta, seguidores, descubrimientos) a quien recibió algo hace poco",
    run: async () => ({ awarded: await awardRecentActivity(15) }),
  },
  {
    name: "daily-purge",
    cron: "0 4 * * *",
    description: "Purga cuentas y posts borrados hace 30 días, registros sin verificar, reservas, sesiones, impresiones y estados caducados",
    run: async () => {
      // Cada limpieza va por su cuenta: si una falla (p. ej. un bloqueo), las
      // demás siguen. Al final se avisa del fallo para que pg-boss reintente
      // (todas son idempotentes y borran por tandas).
      const steps: [string, () => Promise<number | void>][] = [
        ["accounts", purgeDeactivatedAccounts],
        ["posts", purgeDeletedPosts],
        ["unverified", () => purgeStaleUnverifiedUsers(24)],
        ["reservations", purgeExpiredUsernameReservations],
        ["authData", purgeExpiredAuthData],
        ["feedData", purgeFeedData],
        ["rateLimits", purgeRateLimits],
        ["statuses", purgeExpiredStatuses],
        ["orphanMedia", purgeOrphanMedia],
        ["orphanPostMedia", purgeOrphanPostMedia],
        ["notifications", purgeOldNotifications],
      ];
      const out: Record<string, number> = {};
      const failed: string[] = [];
      for (const [name, step] of steps) {
        try {
          out[name] = Number((await step()) ?? 0);
        } catch (e) {
          failed.push(name);
          console.error(`[daily-purge] falló ${name}:`, e instanceof Error ? e.message : e);
        }
      }
      if (failed.length) throw new Error(`daily-purge: fallaron ${failed.join(", ")}`);
      return out;
    },
  },
  {
    name: "storage-cleanup",
    cron: "15 * * * *",
    description: "Borra del almacenamiento las imágenes huérfanas",
    run: async () => ({ deleted: await processStorageDeletions(500) }),
  },
  {
    name: "plays-partitions",
    cron: "0 3 1 * *",
    description: "Crea las particiones de reproducciones de los próximos meses y borra las de más de 90 días",
    run: async () => maintainPlayPartitions(),
  },
  {
    name: "catalog-availability",
    cron: "30 4 * * *",
    description: "Comprueba que las previews de las canciones sigan disponibles",
    run: async () => checkAvailability(200),
  },
];

export function findJob(name: string): JobDefinition {
  const job = JOBS.find((j) => j.name === name);
  if (!job) throw new Error(`Tarea desconocida: ${name}`);
  return job;
}
