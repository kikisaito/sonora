import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/core/db";
import {
  changeUsername,
  completeOnboarding,
  deactivateAccount,
  getMyAccount,
  getProfileByUsername,
  markTourSeen,
  isUsernameAvailable,
  purgeDeactivatedAccounts,
  reactivateAccount,
  setAvatar,
  setPrivacy,
  updateProfile,
} from "@/server/modules/users";
import { resetDb } from "../helpers/db";
import { addComment, likeComment } from "@/server/modules/comments";
import { like, save } from "@/server/modules/interactions";
import { createUser, follow } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";
import { testImage } from "../helpers/images";

const genreIds = async (n: number) => (await db().selectFrom("genres").select("id").orderBy("id").limit(n).execute()).map((g) => g.id);

async function newSignup(email = "nueva@test.local") {
  return db()
    .insertInto("users")
    .values({ email, email_verified: true, display_name: "Nueva" })
    .returning("id")
    .executeTakeFirstOrThrow();
}

beforeEach(resetDb);

describe("recorrido guiado", () => {
  it("queda pendiente al terminar el registro y se guarda en la cuenta al verlo", async () => {
    const u = await newSignup();
    expect((await getMyAccount(u)).tourPending).toBe(false); // sin registro terminado, aún no
    await completeOnboarding(u, { username: "tour_1", genreIds: await genreIds(3), acceptTerms: true, ageConfirmed: true });
    expect((await getMyAccount(u)).tourPending).toBe(true);
    await markTourSeen(u);
    expect((await getMyAccount(u)).tourPending).toBe(false);
  });

  it("es idempotente: verlo otra vez no cambia la fecha de la primera", async () => {
    const u = await createUser();
    await markTourSeen(u);
    const first = (await db().selectFrom("users").select("tour_seen_at").where("id", "=", u.id).executeTakeFirstOrThrow()).tour_seen_at;
    await new Promise((r) => setTimeout(r, 15));
    await markTourSeen(u);
    const again = (await db().selectFrom("users").select("tour_seen_at").where("id", "=", u.id).executeTakeFirstOrThrow()).tour_seen_at;
    expect(again?.getTime()).toBe(first?.getTime());
  });

  it("tiene límite de peticiones (no sirve para escribir sin parar)", async () => {
    const u = await createUser();
    for (let i = 0; i < 20; i++) await markTourSeen(u);
    await expect(markTourSeen(u)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});

describe("onboarding", () => {
  it("guarda @usuario, géneros y aceptación de políticas", async () => {
    const u = await newSignup();
    await completeOnboarding(u, { username: "Nueva_1", genreIds: await genreIds(3), acceptTerms: true, ageConfirmed: true });
    const me = await getMyAccount(u);
    expect(me).toMatchObject({ username: "nueva_1", onboarded: true, mustAcceptTerms: false });
  });

  it("exige al menos 3 géneros y aceptar las políticas", async () => {
    const u = await newSignup();
    await expect(completeOnboarding(u, { username: "nueva", genreIds: await genreIds(2), acceptTerms: true, ageConfirmed: true })).rejects.toThrow(/al menos 3/);
    // @ts-expect-error: acceptTerms debe ser true
    await expect(completeOnboarding(u, { username: "nueva", genreIds: await genreIds(3), acceptTerms: false })).rejects.toThrow(/aceptar/);
  });

  it("rechaza un @usuario ocupado", async () => {
    await createUser({ username: "ocupado" });
    const u = await newSignup();
    expect(await isUsernameAvailable("ocupado")).toBe(false);
    await expect(completeOnboarding(u, { username: "ocupado", genreIds: await genreIds(3), acceptTerms: true, ageConfirmed: true })).rejects.toThrow(/no está disponible/);
  });
});

describe("perfil", () => {
  it("actualiza datos y géneros favoritos", async () => {
    const u = await createUser({ username: "ana" });
    await updateProfile(u, { displayName: "Ana M", bio: "Música todo el día", accentColor: "#18C29C", favoriteGenreIds: await genreIds(2) });
    const p = await getProfileByUsername(u, "ana");
    expect(p).toMatchObject({ displayName: "Ana M", bio: "Música todo el día", accentColor: "#18c29c", isMe: true, relation: null });
    expect(p.favoriteGenres).toHaveLength(2);
  });

  it("perfil privado: quien no sigue solo ve la ficha básica", async () => {
    const ana = await createUser({ username: "ana", isPrivate: true });
    const beto = await createUser({ username: "beto" });
    await updateProfile(ana, { location: "CDMX", favoriteGenreIds: await genreIds(1) });

    const ajeno = await getProfileByUsername(beto, "ana");
    expect(ajeno).toMatchObject({ canViewFull: false, location: null, favoriteGenres: [] });

    await follow(beto, ana);
    const seguidor = await getProfileByUsername(beto, "ana");
    expect(seguidor).toMatchObject({ canViewFull: true, location: "CDMX", relation: { following: "accepted" } });
  });

  it("al hacerse pública acepta las solicitudes pendientes", async () => {
    const ana = await createUser({ username: "ana", isPrivate: true });
    const beto = await createUser({ username: "beto" });
    await db().insertInto("follows").values({ follower_id: beto.id, followee_id: ana.id, status: "pending" }).execute();
    await setPrivacy(ana, false);
    expect((await getProfileByUsername(beto, "ana")).relation?.following).toBe("accepted");
  });

  it("cambiar @usuario: una vez cada 30 días y el antiguo queda reservado", async () => {
    const ana = await createUser({ username: "ana" });
    await changeUsername(ana, "ana_m");
    await expect(changeUsername(ana, "ana_x")).rejects.toThrow(/30 días/);
    expect(await isUsernameAvailable("ana")).toBe(false);
    expect(await isUsernameAvailable("ana", ana.id)).toBe(true);
  });

  it("sube la foto de perfil y encola la anterior para borrarla", async () => {
    const ana = await createUser({ username: "ana" });
    const first = await setAvatar(ana, await testImage());
    await setAvatar(ana, await testImage());
    expect(new URL(first).pathname).toMatch(/avatars\/.+\.webp$/);
    expect(await db().selectFrom("storage_deletions").select("path").execute()).toHaveLength(1);
  });
});

describe("borrar y recuperar la cuenta", () => {
  it("desactiva, cierra sesiones y oculta el perfil", async () => {
    const ana = await createUser({ username: "ana" });
    const beto = await createUser({ username: "beto" });
    await deactivateAccount({ ...ana, sessionCreatedAt: new Date() });
    await expect(getProfileByUsername(beto, "ana")).rejects.toThrow(/no encontrado/);
  });

  it("se recupera dentro de 30 días y se purga después", async () => {
    const ana = await createUser({ username: "ana" });
    await deactivateAccount({ ...ana, sessionCreatedAt: new Date() });
    expect(await reactivateAccount(ana.id)).toBe(true);

    await deactivateAccount({ ...ana, sessionCreatedAt: new Date() });
    await db().updateTable("users").set({ deactivated_at: new Date(Date.now() - 31 * 86_400_000) }).where("id", "=", ana.id).execute();
    expect(await reactivateAccount(ana.id)).toBe(false);
    expect(await purgeDeactivatedAccounts()).toBe(1);
  });

  it("purga a la vez dos cuentas que se seguían, se daban me gusta y se comentaban (antes fallaba la FK de los contadores)", async () => {
    mockDeezerCatalog();
    const a = await createUser();
    const b = await createUser();
    const pa = await publish(a);
    const pb = await publish(b);
    await follow(a, b);
    await follow(b, a);
    await like(a, pb.id);
    await like(b, pa.id);
    await save(a, pb.id);
    const cb = await addComment(b, pa.id, { body: "buenísima" });
    await likeComment(a, cb.id, true);
    await addComment(a, pb.id, { body: "respuesta", parentId: (await addComment(b, pb.id, { body: "hilo" })).id });
    const c = await createUser(); // sigue viva: sus contadores deben quedar bien
    await follow(c, a);
    await like(c, pa.id);
    await db()
      .updateTable("users")
      .set({ status: "deactivated", deactivated_at: new Date(Date.now() - 31 * 86_400_000) })
      .where("id", "in", [a.id, b.id])
      .execute();
    expect(await purgeDeactivatedAccounts()).toBe(2);
    const stats = await db().selectFrom("user_stats").select(["following_count", "follower_count"]).where("user_id", "=", c.id).executeTakeFirstOrThrow();
    expect(stats).toEqual({ following_count: 0, follower_count: 0 });
  });
});
