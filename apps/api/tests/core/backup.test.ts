import { describe, expect, it } from "vitest";
import { BACKUP_KEY_RE } from "@/server/modules/media";
import { backupKey, toPrune } from "@/worker/backup";

const DAY = 86_400_000;
const now = new Date("2026-12-16T03:30:00Z");
const at = (daysAgo: number) => ({ key: `backups/sonora-${daysAgo}.dump`, at: new Date(now.getTime() - daysAgo * DAY) });

describe("copias de seguridad", () => {
  it("el nombre sigue el formato que se puede guardar (y que nunca se sirve)", () => {
    const key = backupKey(now);
    expect(key).toBe("backups/sonora-20261216T033000Z.dump.enc");
    expect(BACKUP_KEY_RE.test(key)).toBe(true);
    expect(BACKUP_KEY_RE.test("backups/../posts/x.dump")).toBe(false);
  });

  it("se borran las de más de 14 días, pero nunca las 3 más nuevas", () => {
    expect(toPrune([at(1), at(2), at(3), at(15), at(20)], now)).toEqual(["backups/sonora-15.dump", "backups/sonora-20.dump"]);
    expect(toPrune([at(1), at(2), at(15), at(20)], now)).toEqual(["backups/sonora-20.dump"]);
    // Si el worker estuvo parado semanas, las 3 más nuevas se quedan aunque sean viejas
    expect(toPrune([at(30), at(31), at(32), at(40)], now)).toEqual(["backups/sonora-40.dump"]);
    expect(toPrune([], now)).toEqual([]);
  });
});
