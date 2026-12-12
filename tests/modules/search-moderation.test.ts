import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import {
  changeRole,
  deletePostAsStaff,
  dismissReport,
  hidePost,
  listModerationLog,
  listReports,
  report,
  suspendUser,
  reactivateUser,
} from "@/server/modules/moderation";
import { explore } from "@/server/modules/feed";
import { getPost } from "@/server/modules/posts";
import { search } from "@/server/modules/search";
import { updateProfile } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";
import { dzTrack, mockFetch } from "../helpers/fetch";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("search", () => {
  it("encuentra canciones, artistas, usuarios, hashtags y texto (sin tildes)", async () => {
    mockFetch(
      (u) => (u.pathname === "/track/1" ? dzTrack(1, { title: "Canción del Mariachi", artist: [9, "Antonio Banderas"] }) : undefined),
      (u) => (u.pathname.startsWith("/album/") ? { genres: { data: [{ name: "Latin Music" }] } } : undefined),
    );
    const ana = await createUser({ username: "ana_musica" });
    await updateProfile(ana, { displayName: "Ana Peña" });
    await publish(ana, { providerTrackId: "1", description: "Perfecta para una carretera al atardecer #RoadTrip" });

    const viewer = await createUser();
    const r = await search(viewer, "cancion");
    expect(r.songs.map((s) => s.title)).toEqual(["Canción del Mariachi"]);
    expect(r.songs[0]!.artists).toEqual(["Antonio Banderas"]);
    expect((await search(viewer, "banderas")).artists[0]!.name).toBe("Antonio Banderas");
    expect((await search(viewer, "pena")).users.map((u) => u.username)).toEqual(["ana_musica"]);
    expect((await search(viewer, "#road")).hashtags).toEqual([{ tag: "roadtrip", postCount: 1 }]);
    expect((await search(viewer, "carreteras al atardecer")).posts).toHaveLength(1); // raíces en español: carreteras ≈ carretera
  });

  it("los posts que no puedo ver no aparecen", async () => {
    const ana = await createUser();
    await publish(ana, { description: "secreto especial", visibility: "followers" });
    expect((await search(await createUser(), "secreto")).posts).toHaveLength(0);
    expect((await search(ana, "secreto")).posts).toHaveLength(1);
  });

  it("valida la consulta", async () => {
    await expect(search(await createUser(), "a")).rejects.toThrow(/al menos 2/);
  });
});

describe("moderation", () => {
  it("reportar: una vez, y no a uno mismo", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await report(beto, { postId: p.id, reason: "spam" });
    await expect(report(beto, { postId: p.id, reason: "spam" })).rejects.toThrow(/Ya lo reportaste/);
    await expect(report(ana, { postId: p.id, reason: "spam" })).rejects.toThrow(/propia/);
    await expect(report(ana, { userId: ana.id, reason: "spam" })).rejects.toThrow(/ti mismo/);
  });

  it("el staff ve lo reportado, oculta el post y queda auditado", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const admin = await createUser({ role: "admin", username: "moderadora" });
    const p = await publish(ana, { visibility: "followers" });
    await expect(getPost(admin, p.id)).rejects.toThrow(); // sin reporte, el staff no lo ve
    await db().insertInto("reports").values({ reporter_id: beto.id, target_post_id: p.id, reason: "offensive" }).execute();

    const { items } = await listReports(admin);
    expect(items[0]).toMatchObject({ reason: "offensive", post: { id: p.id }, reporter: { id: beto.id } });

    await hidePost(admin, p.id, { reportId: items[0]!.id, note: "Lenguaje ofensivo" });
    expect((await listReports(admin)).items).toHaveLength(0);
    const log = await listModerationLog(admin);
    expect(log[0]).toMatchObject({ action: "hide_post", actorUsername: "moderadora", targetPostId: p.id, note: "Lenguaje ofensivo" });
  });

  it("jerarquía: admin no modera a otro admin ni a un dev; solo dev cambia roles", async () => {
    const admin = await createUser({ role: "admin" });
    const admin2 = await createUser({ role: "admin" });
    const dev = await createUser({ role: "dev" });
    const user = await createUser();
    await expect(suspendUser(admin, admin2.id)).rejects.toThrow(/permiso/);
    await expect(suspendUser(admin, dev.id)).rejects.toThrow(/permiso/);
    await expect(changeRole(admin, user.id, "admin")).rejects.toThrow(/Solo un dev/);
    await changeRole(dev, user.id, "admin");
    await suspendUser(dev, admin2.id);
    expect((await listModerationLog(dev)).map((l) => l.action)).toEqual(["suspend_user", "change_role"]);
  });

  it("suspender oculta sus posts del feed; reactivar los devuelve", async () => {
    const [ana, viewer] = await Promise.all([createUser(), createUser()]);
    const admin = await createUser({ role: "admin" });
    await publish(ana);
    await suspendUser(admin, ana.id, { note: "spam masivo" });
    expect((await explore(viewer)).items).toHaveLength(0);
    await reactivateUser(admin, ana.id);
    expect((await explore(viewer)).items).toHaveLength(1);
  });

  it("borrar como staff y descartar reportes", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const admin = await createUser({ role: "admin" });
    const p = await publish(ana);
    await report(beto, { userId: ana.id, reason: "impersonation" });
    const [r] = (await listReports(admin)).items;
    await dismissReport(admin, r!.id, { note: "No es suplantación" });
    await deletePostAsStaff(admin, p.id);
    await expect(getPost(beto, p.id)).rejects.toThrow();
  });

  it("un usuario normal no puede usar acciones del staff", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await expect(hidePost(beto, p.id)).rejects.toThrow(/moderadores/);
  });
});
