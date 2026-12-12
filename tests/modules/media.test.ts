import { beforeEach, describe, expect, it } from "vitest";
import sharp from "sharp";
import { db } from "@/server/core/db";
import { processImage, processStorageDeletions, publicUrl, uploadImage } from "@/server/modules/media";
import { resetDb } from "../helpers/db";
import { testImage, urlExists } from "../helpers/images";

beforeEach(resetDb);

describe("processImage", () => {
  it("recorta el avatar a 400×400 en WebP", async () => {
    const out = await processImage(await testImage(1200, 800), "avatar");
    expect(out).toMatchObject({ width: 400, height: 400 });
    expect((await sharp(out.data).metadata()).format).toBe("webp");
  });

  it("no agranda las imágenes pequeñas de los posts", async () => {
    const out = await processImage(await testImage(500, 700), "post");
    expect(out).toMatchObject({ width: 500, height: 700 });
  });

  it("rechaza lo que no es una imagen", async () => {
    await expect(processImage(Buffer.from("hola, no soy una imagen"), "post")).rejects.toThrow(/Formato no admitido|no es una imagen/);
  });
});

describe("almacenamiento S3 (RustFS)", () => {
  it("sube la imagen, es accesible por URL y se borra desde la cola", async () => {
    const { path } = await uploadImage("post", "00000000-0000-0000-0000-000000000001", await testImage());
    expect(path).toMatch(/^posts\/.+\.webp$/);
    const url = (await publicUrl(path))!;
    expect(url).toContain("X-Amz-Signature"); // URL firmada: el bucket es privado
    expect(await urlExists(url)).toBe(true);

    await db().insertInto("storage_deletions").values({ path }).execute();
    expect(await processStorageDeletions()).toBe(1);
    expect(await urlExists(url)).toBe(false);
    expect(await db().selectFrom("storage_deletions").select("path").execute()).toHaveLength(0);
  });

  it("publicUrl solo acepta URLs externas https de dominios conocidos", async () => {
    expect(await publicUrl("https://lh3.googleusercontent.com/a/x")).toBe("https://lh3.googleusercontent.com/a/x");
    expect(await publicUrl("http://lh3.googleusercontent.com/a/x")).toBeNull();
    expect(await publicUrl("https://evil.example.com/x.png")).toBeNull();
    expect(await publicUrl("javascript:alert(1)")).toBeNull();
    expect(await publicUrl("../../etc/passwd")).toBeNull();
    expect(await publicUrl(null)).toBeNull();
  });
});
