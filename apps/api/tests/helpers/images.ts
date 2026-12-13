import sharp from "sharp";

/** Imagen PNG de prueba del tamaño pedido. */
export function testImage(width = 800, height = 600): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 255, g: 92, b: 138 } } }).png().toBuffer();
}

/** Comprueba si una URL pública responde 200 (fetch real, sin simular). */
export async function urlExists(url: string): Promise<boolean> {
  const res = await fetch(url, { method: "GET" });
  return res.ok;
}

/** GIF animado de prueba con `frames` fotogramas de colores distintos. */
export async function testGif(frames = 3, width = 60, height = 40): Promise<Buffer> {
  const pages = await Promise.all(
    Array.from({ length: frames }, (_, i) =>
      sharp({ create: { width, height, channels: 3, background: { r: (i * 80) % 256, g: 40, b: 200 } } }).png().toBuffer(),
    ),
  );
  return sharp(pages, { join: { animated: true } }).gif().toBuffer();
}

/** Cajas mínimas de un MP4 (ftyp + moov/mvhd v0) con la duración pedida. */
export function testMp4(seconds: number, brand = "isom"): Buffer {
  const box = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(8 + body.length, 0);
    head.write(type, 4, "ascii");
    return Buffer.concat([head, body]);
  };
  const ftyp = box("ftyp", Buffer.concat([Buffer.from(brand, "ascii"), Buffer.alloc(4), Buffer.from("isommp41", "ascii")]));
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt8(0, 0); // versión 0
  mvhd.writeUInt32BE(1000, 12); // timescale
  mvhd.writeUInt32BE(Math.round(seconds * 1000), 16); // duración
  const moov = box("moov", box("mvhd", mvhd));
  const mdat = box("mdat", Buffer.alloc(256, 7));
  return Buffer.concat([ftyp, mdat, moov]);
}
