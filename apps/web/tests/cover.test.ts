/** Portadas al tamaño justo (estrés y rendimiento v3.6). */
import { describe, expect, it } from "vitest";
import { cover, coverSrcSet, isCover } from "@/lib/cover";

const DZ = "https://cdn-images.dzcdn.net/images/cover/0b56f4eee05fa1ea753c5654b2cdb70c/1000x1000-000000-80-0-0.jpg";
const IT = "https://is1-ssl.mzstatic.com/image/thumb/Music/v4/aa/bb/cc/source/1000x1000bb.jpg";
const SUBIDA = "https://almacen.example/posts/u/abc.webp?X-Amz-Signature=1000x1000bb.jpg";

describe("cover", () => {
  it("pide a Deezer e iTunes el tamaño exacto", () => {
    expect(cover(DZ, 250)).toBe(DZ.replace("1000x1000", "250x250"));
    expect(cover(IT, 500)).toBe(IT.replace("1000x1000bb", "500x500bb"));
  });
  it("deja intactas las fotos subidas, las URLs firmadas y los vacíos", () => {
    expect(cover(SUBIDA, 250)).toBe(SUBIDA);
    expect(isCover(SUBIDA)).toBe(false);
    expect(cover(null, 250)).toBeUndefined();
    expect(cover("", 250)).toBeUndefined();
  });
  it("srcset con tres tamaños solo para portadas", () => {
    expect(coverSrcSet(DZ)).toBe([250, 500, 1000].map((w) => `${DZ.replace("1000x1000", `${w}x${w}`)} ${w}w`).join(", "));
    expect(coverSrcSet(SUBIDA)).toBeUndefined();
  });
});
