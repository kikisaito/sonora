/**
 * Equipo de moderación: la cuenta dueña invita, la persona decide en un aviso
 * y solo al aceptar recibe el rol (que exige MFA para usar el panel).
 */
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/core/db";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { inviteModerator, listReports, removeFromTeam, respondStaffInvitation, staffTeam } from "@/server/modules/moderation";
import { listNotifications } from "@/server/modules/notifications";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
});

const role = async (id: string) => (await db().selectFrom("users").select("role").where("id", "=", id).executeTakeFirstOrThrow()).role;
const invites = async (u: Parameters<typeof listNotifications>[0]) => (await listNotifications(u)).items.filter((n) => n.kind === "staff_invite");

describe("invitar a moderar", () => {
  it("le llega un aviso; al aceptar pasa a moderación y queda en la auditoría", async () => {
    const [dev, ana] = await Promise.all([createUser({ role: "dev" }), createUser()]);
    await inviteModerator(dev, `@${ana.username}`);
    expect(await role(ana.id)).toBe("user"); // todavía no
    const [n] = await invites(ana);
    expect(n?.actor?.id).toBe(dev.id);
    expect(await respondStaffInvitation(ana, true)).toEqual({ role: "admin" });
    expect(await role(ana.id)).toBe("admin");
    expect(await invites(ana)).toHaveLength(0); // el aviso se quita al responder
    const log = await db().selectFrom("moderation_log").selectAll().where("action", "=", "change_role").execute();
    expect(log.some((l) => l.target_user_id === ana.id)).toBe(true);
    const team = await staffTeam(dev);
    expect(team.members.find((m) => m.user.id === ana.id)).toMatchObject({ role: "admin", mfa: false });
  });

  it("con el rol pero sin MFA no puede usar el panel; con MFA sí", async () => {
    const [dev, ana] = await Promise.all([createUser({ role: "dev" }), createUser()]);
    await inviteModerator(dev, ana.username);
    await respondStaffInvitation(ana, true);
    await expectAppError(listReports({ ...ana, role: "admin", mfa: false }), ["FORBIDDEN"]);
    await db().updateTable("users").set({ two_factor_enabled: true }).where("id", "=", ana.id).execute();
    await expect(listReports({ ...ana, role: "admin", mfa: true })).resolves.toBeTruthy();
  });

  it("rechazar no cambia nada; se puede volver a invitar y vuelve a avisar", async () => {
    const [dev, ana] = await Promise.all([createUser({ role: "dev" }), createUser()]);
    await inviteModerator(dev, ana.username);
    await respondStaffInvitation(ana, false);
    expect(await role(ana.id)).toBe("user");
    expect((await staffTeam(dev)).invitations[0]).toMatchObject({ status: "declined" });
    await expectAppError(respondStaffInvitation(ana, true), ["NOT_FOUND"]); // ya no hay invitación
    await inviteModerator(dev, ana.username);
    expect(await invites(ana)).toHaveLength(1);
  });

  it("solo la cuenta dueña invita; un Viewer falsificado tampoco, ni escribiendo en la tabla", async () => {
    const [dev, admin, ana, beto] = await Promise.all([createUser({ role: "dev" }), createUser({ role: "admin" }), createUser(), createUser()]);
    await expectAppError(inviteModerator(admin, ana.username), ["FORBIDDEN"]);
    await expectAppError(inviteModerator(beto, ana.username), ["FORBIDDEN"]);
    await expectAppError(inviteModerator({ ...beto, role: "dev", mfa: true }, ana.username), ["FORBIDDEN"]);
    await expect(db().insertInto("staff_invitations").values({ user_id: ana.id, invited_by: beto.id }).execute()).rejects.toThrow(/cuenta dueña/);
    // Sin invitación pendiente nadie se da el rol a sí mismo
    await expectAppError(respondStaffInvitation(ana, true), ["NOT_FOUND"]);
    expect(await role(ana.id)).toBe("user");
    // A quien ya es staff no se le invita
    await expectAppError(inviteModerator(dev, admin.username), ["CONFLICT"]);
    await expectAppError(inviteModerator(dev, "no_existe_nadie"), ["NOT_FOUND"]);
    await expectAppError(inviteModerator(dev, "x' or 1=1"), ["VALIDATION"]);
  });

  it("retirar: quita la invitación pendiente (y su aviso) o el rol de moderación", async () => {
    const [dev, ana, beto] = await Promise.all([createUser({ role: "dev" }), createUser(), createUser()]);
    await inviteModerator(dev, ana.username);
    await removeFromTeam(dev, ana.id);
    expect(await invites(ana)).toHaveLength(0);
    await expectAppError(respondStaffInvitation(ana, true), ["NOT_FOUND"]);
    await inviteModerator(dev, beto.username);
    await respondStaffInvitation(beto, true);
    await removeFromTeam(dev, beto.id);
    expect(await role(beto.id)).toBe("user");
    await expectAppError(removeFromTeam(dev, dev.id), ["VALIDATION"]);
  });

  it("aceptar dos veces a la vez solo cambia el rol una vez", async () => {
    const [dev, ana] = await Promise.all([createUser({ role: "dev" }), createUser()]);
    await inviteModerator(dev, ana.username);
    const r = await Promise.allSettled(Array.from({ length: 5 }, () => respondStaffInvitation(ana, true)));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await role(ana.id)).toBe("admin");
  });
});
