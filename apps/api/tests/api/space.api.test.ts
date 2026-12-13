/**
 * Rutas HTTP del Space y del estado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as space from "@/app/api/users/[username]/space/route";
import * as mySpace from "@/app/api/me/space/route";
import * as status from "@/app/api/me/status/route";
import { resetDb } from "../helpers/db";
import { apiUser, call } from "../helpers/http";

beforeEach(resetDb);
afterEach(() => vi.unstubAllGlobals());

describe("Space por HTTP", () => {
  it("guardar, leer y publicar estado", async () => {
    const ana = await apiUser();
    const put = await call(mySpace.PUT, { method: "PUT", path: "/api/me/space", user: ana, body: { tiles: [{ kind: "header", text: "Mi rincón" }] } });
    expect(put.status).toBe(200);
    expect(put.body.tiles[0].text).toBe("Mi rincón");
    expect((await call(status.PUT, { method: "PUT", path: "/api/me/status", user: ana, body: { text: "Con audífonos" } })).status).toBe(200);
    const get = await call(space.GET, { path: `/api/users/${ana.username}/space`, user: ana, params: { username: ana.username } });
    expect(get.body).toMatchObject({ tiles: [{ kind: "header" }], status: { text: "Con audífonos" } });
    expect(typeof get.body.status.setAt).toBe("string");
  });

  it("exige sesión y Origin de la web para escribir", async () => {
    const ana = await apiUser();
    expect((await call(mySpace.PUT, { method: "PUT", path: "/api/me/space", body: { tiles: [] } })).status).toBe(401);
    expect((await call(mySpace.PUT, { method: "PUT", path: "/api/me/space", user: ana, origin: "https://evil.example", body: { tiles: [] } })).status).toBe(403);
  });

  it("errores de validación con mensaje en español", async () => {
    const ana = await apiUser();
    const r = await call(mySpace.PUT, { method: "PUT", path: "/api/me/space", user: ana, body: { tiles: [{ kind: "header", text: "" }] } });
    expect(r.status).toBe(422);
    expect(r.body.error).toBe("VALIDATION");
  });
});
