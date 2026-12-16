/**
 * Estilo de las publicaciones (módulo posts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetLocalRateLimits } from "@/server/core/rate-limit";
import { editPost } from "@/server/modules/posts";
import { resetDb } from "../helpers/db";
import { expectAppError } from "../helpers/expect";
import { createUser } from "../helpers/factories";
import { mockDeezerCatalog, publish } from "../helpers/posts";

beforeEach(async () => {
  await resetDb();
  resetLocalRateLimits();
  vi.unstubAllGlobals();
  mockDeezerCatalog();
});

describe("estilo de la publicación", () => {
  it("por defecto es la tarjeta de vidrio", async () => {
    const u = await createUser();
    const p = await publish(u);
    expect(p.style).toEqual({ theme: "glass", color: null, layout: "stack", textStyle: "normal", font: "sonora", sticker: null, badge: null });
  });

  it("guarda tema, color, composición, texto y emoji", async () => {
    const u = await createUser();
    const p = await publish(u, {
      description: "La escuché en el tren",
      style: { theme: "color", color: "#3A0CA3", layout: "overlay", textStyle: "headline", sticker: "🎧" },
    });
    expect(p.style).toEqual({ theme: "color", color: "#3a0ca3", layout: "overlay", textStyle: "headline", font: "sonora", sticker: "🎧", badge: null });
  });

  it("acepta emojis compuestos pero solo uno", async () => {
    const u = await createUser();
    expect((await publish(u, { style: { sticker: "👩🏽‍🎤" } })).style.sticker).toBe("👩🏽‍🎤");
    expect((await publish(u, { style: { sticker: "🇲🇽" } })).style.sticker).toBe("🇲🇽");
    await expectAppError(publish(u, { style: { sticker: "🎧🎸" } }), ["VALIDATION"]);
    await expectAppError(publish(u, { style: { sticker: "ab" } }), ["VALIDATION"]);
    await expectAppError(publish(u, { style: { sticker: "<b>" } }), ["VALIDATION"]);
  });

  it("el tema de color necesita un color válido", async () => {
    const u = await createUser();
    await expectAppError(publish(u, { style: { theme: "color" } }), ["VALIDATION"]);
    await expectAppError(publish(u, { style: { theme: "color", color: "url(javascript:alert(1))" } }), ["VALIDATION"]);
    await expectAppError(publish(u, { style: { layout: "grid" as never } }), ["VALIDATION"]);
  });

  it("el autor puede cambiar el estilo después", async () => {
    const u = await createUser();
    const p = await publish(u);
    const e = await editPost(u, p.id, { style: { theme: "light", layout: "quote", textStyle: "quiet" } });
    expect(e.style).toMatchObject({ theme: "light", layout: "quote", textStyle: "quiet" });
    const otro = await createUser();
    await expectAppError(editPost(otro, p.id, { style: { theme: "dark" } }), ["NOT_FOUND"]);
  });
});

describe("inicio de la vista previa", () => {
  it("se guarda el segundo elegido (0–25) y por defecto empieza en 0", async () => {
    const ana = await createUser();
    expect((await publish(ana, { previewStartSec: 12 })).previewStartSec).toBe(12);
    expect((await publish(ana)).previewStartSec).toBe(0);
    await expect(publish(ana, { previewStartSec: 26 })).rejects.toThrow(/segundo 25/);
    await expect(publish(ana, { previewStartSec: -1 })).rejects.toThrow();
    await expect(publish(ana, { previewStartSec: 2.5 })).rejects.toThrow(/entero/);
  });
});
