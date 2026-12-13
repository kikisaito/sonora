/**
 * OWASP A01 (control de acceso roto): IDOR, escalada de privilegios y fugas
 * de información privada por canales indirectos (búsqueda, contadores,
 * listados, menciones, sugerencias, staff).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/core/db";
import { explore, forYou, following } from "@/server/modules/feed";
import { like, listLikers, listMyLikes } from "@/server/modules/interactions";
import { changeRole, hidePost, listModerationLog, listReports, suspendUser } from "@/server/modules/moderation";
import { deletePost, editPost, getPost, listByArtist, listByHashtag, listBySong, listTrash, restorePost } from "@/server/modules/posts";
import { listSuggestions, processRecoQueue } from "@/server/modules/reco";
import { search } from "@/server/modules/search";
import { getSong } from "@/server/modules/catalog";
import {
  acceptFollowRequest,
  addGroupMember,
  deleteGroup,
  follow,
  listFollowers,
  listGroupMembers,
  listMyGroups,
  removeGroupMember,
  renameGroup,
} from "@/server/modules/social";
import { getProfileByUsername } from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser, follow as followAccepted } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  mockDeezerCatalog();
});
afterEach(() => vi.unstubAllGlobals());

describe("IDOR: actuar sobre recursos de otra persona", () => {
  it("posts ajenos: editar, borrar, restaurar y ver papelera", async () => {
    const [ana, mallory] = await Promise.all([createUser(), createUser()]);
    const p = await publish(ana);
    await expectAppError(editPost(mallory, p.id, { description: "hackeado" }), ["NOT_FOUND"]);
    await expectAppError(deletePost(mallory, p.id), ["NOT_FOUND"]);
    await deletePost(ana, p.id);
    await expectAppError(restorePost(mallory, p.id), ["NOT_FOUND"]);
    expect(await listTrash(mallory)).toHaveLength(0);
  });

  it("grupos ajenos: ver, renombrar, borrar, añadir y quitar miembros", async () => {
    const [ana, beto, mallory] = await Promise.all([createUser(), createUser(), createUser()]);
    await followAccepted(beto, ana);
    await followAccepted(mallory, ana);
    const [cf] = await listMyGroups(ana);
    await addGroupMember(ana, cf!.id, beto.id);
    await expectAppError(listGroupMembers(mallory, cf!.id), ["NOT_FOUND"]);
    await expectAppError(addGroupMember(mallory, cf!.id, mallory.id), ["NOT_FOUND"]);
    await expectAppError(removeGroupMember(mallory, cf!.id, beto.id), ["NOT_FOUND"]);
    await expectAppError(renameGroup(mallory, cf!.id, "x"), ["NOT_FOUND"]);
    await expectAppError(deleteGroup(mallory, cf!.id), ["NOT_FOUND"]);
    expect(await listGroupMembers(ana, cf!.id)).toHaveLength(1);
  });

  it("aceptar solicitudes dirigidas a otra persona", async () => {
    const ana = await createUser({ isPrivate: true });
    const [beto, mallory] = await Promise.all([createUser(), createUser()]);
    await follow(beto, ana.id);
    await expectAppError(acceptFollowRequest(mallory, beto.id), ["NOT_FOUND"]);
    expect((await db().selectFrom("follows").select("status").executeTakeFirstOrThrow()).status).toBe("pending");
  });

  it("usar la sesión de feed de otra persona", async () => {
    const [ana, mallory, autor] = await Promise.all([createUser(), createUser(), createUser()]);
    await publish(autor, { visibility: "followers" });
    await followAccepted(ana, autor);
    const s = await forYou(ana);
    const stolen = await forYou(mallory, { sessionId: s.sessionId });
    expect(stolen.sessionId).not.toBe(s.sessionId);
    expect(stolen.items).toHaveLength(0);
  });
});

describe("escalada de privilegios", () => {
  it("un usuario no usa acciones de staff; un admin no se asciende", async () => {
    const [user, admin, dev] = await Promise.all([createUser(), createUser({ role: "admin" }), createUser({ role: "dev" })]);
    const p = await publish(dev);
    await expectAppError(hidePost(user, p.id), ["FORBIDDEN"]);
    await expectAppError(listReports(user), ["FORBIDDEN"]);
    await expectAppError(listModerationLog(user), ["FORBIDDEN"]);
    await expectAppError(changeRole(admin, admin.id, "dev"), ["FORBIDDEN"]);
    await expectAppError(changeRole(dev, dev.id, "user"), ["FORBIDDEN"]); // nadie se modera a sí mismo
    await expectAppError(suspendUser(admin, dev.id), ["FORBIDDEN"]);
    await expectAppError(hidePost(admin, p.id), ["FORBIDDEN"]); // post de un dev
  });

  it("un Viewer con rol falsificado no salta la jerarquía (la BD manda)", async () => {
    const user = await createUser();
    const victim = await createUser();
    const forged = { ...user, role: "dev" as const };
    await expectAppError(suspendUser(forged, victim.id), ["FORBIDDEN"]);
  });

  it("una cuenta suspendida no puede actuar aunque conserve un Viewer", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    const admin = await createUser({ role: "admin" });
    const p = await publish(beto);
    await suspendUser(admin, ana.id);
    await expectAppError(like(ana, p.id), ["FORBIDDEN", "UNAUTHENTICATED", "NOT_FOUND"]);
    await expectAppError(publish(ana), ["FORBIDDEN", "UNAUTHENTICATED"]);
  });
});

describe("fugas de información privada", () => {
  it("perfil privado: nada en Explorar, búsqueda, hashtag, canción ni artista", async () => {
    const privada = await createUser({ isPrivate: true });
    const extrano = await createUser();
    const p = await publish(privada, { description: "secretísimo #escondido", providerTrackId: "9001" });
    expect((await explore(extrano)).items).toHaveLength(0);
    expect((await search(extrano, "secretísimo")).posts).toHaveLength(0);
    expect((await search(extrano, "#escondido")).hashtags).toHaveLength(0); // el hashtag no cuenta posts privados
    expect((await listByHashtag(extrano, "escondido")).items).toHaveLength(0);
    expect((await listBySong(extrano, p.song.id)).items).toHaveLength(0);
    expect((await listByArtist(extrano, p.song.artists[0]!.id)).items).toHaveLength(0);
    expect((await getSong(p.song.id)).publicPostCount).toBe(0);
  });

  it("listas de seguidores de un perfil privado y 'quién dio me gusta' de un post oculto", async () => {
    const privada = await createUser({ isPrivate: true });
    const [fan, extrano] = await Promise.all([createUser(), createUser()]);
    await followAccepted(fan, privada);
    const p = await publish(privada);
    await like(fan, p.id);
    await expectAppError(listFollowers(extrano, privada.id), ["FORBIDDEN"]);
    await expectAppError(listLikers(extrano, p.id), ["NOT_FOUND"]);
  });

  it("el perfil privado no revela ubicación, portada, géneros ni canción a extraños", async () => {
    const privada = await createUser({ username: "privada", isPrivate: true });
    const extrano = await createUser();
    await db().updateTable("users").set({ location: "Mi casa", banner_path: "banners/x.webp" }).where("id", "=", privada.id).execute();
    const p = await getProfileByUsername(extrano, "privada");
    expect(p).toMatchObject({ canViewFull: false, location: null, bannerUrl: null, favoriteGenres: [], anthem: null });
  });

  it("Siguiendo no muestra posts de una solicitud aún pendiente", async () => {
    const privada = await createUser({ isPrivate: true });
    const fan = await createUser();
    await publish(privada);
    await follow(fan, privada.id);
    expect((await following(fan)).items).toHaveLength(0);
  });

  it("dejar de seguir quita el acceso a posts para seguidores, también en 'Mis me gusta'", async () => {
    const [ana, fan] = await Promise.all([createUser(), createUser()]);
    await followAccepted(fan, ana);
    const p = await publish(ana, { visibility: "followers" });
    await like(fan, p.id);
    await db().deleteFrom("follows").where("follower_id", "=", fan.id).execute();
    await expectAppError(getPost(fan, p.id), ["NOT_FOUND"]);
    expect((await listMyLikes(fan)).items[0]).toMatchObject({ available: false });
  });

  it("el staff no ve posts de 'Amigos cercanos' sin reporte", async () => {
    const [ana, amigo] = await Promise.all([createUser(), createUser()]);
    const admin = await createUser({ role: "admin" });
    await followAccepted(amigo, ana);
    const [cf] = await listMyGroups(ana);
    await addGroupMember(ana, cf!.id, amigo.id);
    const p = await publish(ana, { visibility: "group", audienceGroupId: cf!.id });
    await expectAppError(getPost(admin, p.id), ["NOT_FOUND"]);
  });

  it("publicar con el grupo de otra persona", async () => {
    const [ana, mallory] = await Promise.all([createUser(), createUser()]);
    const [cfAna] = await listMyGroups(ana);
    await expectAppError(publish(mallory, { visibility: "group", audienceGroupId: cfAna!.id }), ["VALIDATION", "NOT_FOUND"]);
  });

  it("las sugerencias no revelan géneros de perfiles privados", async () => {
    const pop = (await db().selectFrom("genres").select("id").where("slug", "=", "pop").executeTakeFirstOrThrow()).id;
    const [yo, privada] = await Promise.all([createUser(), createUser({ isPrivate: true })]);
    await db().insertInto("user_favorite_genres").values([{ user_id: yo.id, genre_id: pop }, { user_id: privada.id, genre_id: pop }]).execute();
    await processRecoQueue();
    for (const s of await listSuggestions(yo)) expect(s.sharedGenres).toHaveLength(0);
  });

  it("una cuenta suspendida desaparece de búsquedas y sus posts del feed", async () => {
    const [ana, viewer] = await Promise.all([createUser({ username: "suspendible" }), createUser()]);
    const admin = await createUser({ role: "admin" });
    await publish(ana, { description: "contenido visible" });
    await suspendUser(admin, ana.id);
    expect((await search(viewer, "suspendible")).users).toHaveLength(0);
    expect((await search(viewer, "contenido visible")).posts).toHaveLength(0);
    expect((await explore(viewer)).items).toHaveLength(0);
  });
});
