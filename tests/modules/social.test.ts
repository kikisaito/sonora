import { beforeEach, describe, expect, it } from "vitest";
import {
  acceptFollowRequest,
  addGroupMember,
  createGroup,
  deleteGroup,
  follow,
  listFollowers,
  listFollowing,
  listFollowRequests,
  listGroupMembers,
  listMyGroups,
  rejectFollowRequest,
  removeFollower,
  unfollow,
} from "@/server/modules/social";
import { resetDb } from "../helpers/db";
import { createUser } from "../helpers/factories";

beforeEach(resetDb);

describe("seguir", () => {
  it("a un perfil público: aceptado al instante (y es idempotente)", async () => {
    const [ana, beto] = await Promise.all([createUser(), createUser()]);
    expect(await follow(beto, ana.id)).toBe("accepted");
    expect(await follow(beto, ana.id)).toBe("accepted");
    expect((await listFollowers(beto, ana.id)).items.map((u) => u.id)).toEqual([beto.id]);
  });

  it("a un perfil privado: solicitud que se acepta o rechaza", async () => {
    const ana = await createUser({ isPrivate: true });
    const [beto, carla] = await Promise.all([createUser(), createUser()]);
    expect(await follow(beto, ana.id)).toBe("pending");
    expect(await follow(carla, ana.id)).toBe("pending");

    const reqs = await listFollowRequests(ana);
    expect(reqs.items.map((r) => r.user.id).sort()).toEqual([beto.id, carla.id].sort());

    await acceptFollowRequest(ana, beto.id);
    await rejectFollowRequest(ana, carla.id);
    expect((await listFollowers(ana, ana.id)).items.map((u) => u.id)).toEqual([beto.id]);
    expect((await listFollowRequests(ana)).items).toHaveLength(0);
  });

  it("no puedes seguirte a ti mismo", async () => {
    const ana = await createUser();
    await expect(follow(ana, ana.id)).rejects.toThrow(/ti mismo/);
  });

  it("las listas de un perfil privado solo las ven sus seguidores", async () => {
    const ana = await createUser({ isPrivate: true });
    const beto = await createUser();
    await expect(listFollowing(beto, ana.id)).rejects.toThrow(/privado/);
    await follow(beto, ana.id);
    await acceptFollowRequest(ana, beto.id);
    await expect(listFollowing(beto, ana.id)).resolves.toBeTruthy();
  });

  it("paginación por cursor sin repetir", async () => {
    const ana = await createUser();
    const fans = await Promise.all(Array.from({ length: 5 }, () => createUser()));
    for (const f of fans) await follow(f, ana.id);
    const p1 = await listFollowers(ana, ana.id, null, 2);
    const p2 = await listFollowers(ana, ana.id, p1.nextCursor, 2);
    const p3 = await listFollowers(ana, ana.id, p2.nextCursor, 2);
    const ids = [...p1.items, ...p2.items, ...p3.items].map((u) => u.id);
    expect(new Set(ids).size).toBe(5);
    expect(p3.nextCursor).toBeNull();
  });
});

describe("grupos de audiencia", () => {
  it("todos tienen 'Amigos cercanos', que no se puede borrar", async () => {
    const ana = await createUser();
    const [cf] = await listMyGroups(ana);
    expect(cf).toMatchObject({ name: "Amigos cercanos", isCloseFriends: true, memberCount: 0 });
    await expect(deleteGroup(ana, cf!.id)).rejects.toThrow(/no se puede borrar/);
  });

  it("solo se añaden seguidores, y dejar de seguir saca del grupo", async () => {
    const ana = await createUser();
    const [beto, carla] = await Promise.all([createUser(), createUser()]);
    const g = await createGroup(ana, "Banda");
    await expect(addGroupMember(ana, g.id, carla.id)).rejects.toThrow(/te siguen/);

    await follow(beto, ana.id);
    await addGroupMember(ana, g.id, beto.id);
    expect((await listGroupMembers(ana, g.id)).map((u) => u.id)).toEqual([beto.id]);

    await unfollow(beto, ana.id);
    expect(await listGroupMembers(ana, g.id)).toHaveLength(0);
  });

  it("quitar un seguidor también lo saca de los grupos", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const [cf] = await listMyGroups(ana);
    await follow(beto, ana.id);
    await addGroupMember(ana, cf!.id, beto.id);
    await removeFollower(ana, beto.id);
    expect(await listGroupMembers(ana, cf!.id)).toHaveLength(0);
  });

  it("no se puede tocar el grupo de otra persona", async () => {
    const ana = await createUser();
    const beto = await createUser();
    const [cf] = await listMyGroups(ana);
    await expect(listGroupMembers(beto, cf!.id)).rejects.toThrow(/no encontrado/);
  });

  it("nombres de grupo únicos por usuario", async () => {
    const ana = await createUser();
    await createGroup(ana, "Banda");
    await expect(createGroup(ana, "Banda")).rejects.toThrow(/Ya tienes/);
  });
});
