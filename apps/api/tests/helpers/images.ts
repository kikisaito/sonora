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
export function testMp4(seconds: number, brand = "isom", opts: { trackSeconds?: number; fragmented?: boolean } = {}): Buffer {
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
  const parts = [box("mvhd", mvhd)];
  if (opts.trackSeconds !== undefined) {
    // Una pista cuya duración (mdhd) no coincide con la de la película
    const mdhd = Buffer.alloc(24);
    mdhd.writeUInt32BE(1000, 12);
    mdhd.writeUInt32BE(Math.round(opts.trackSeconds * 1000), 16);
    parts.push(box("trak", box("mdia", box("mdhd", mdhd))));
  }
  if (opts.fragmented) parts.push(box("mvex", Buffer.alloc(8)));
  const moov = box("moov", Buffer.concat(parts));
  const mdat = box("mdat", Buffer.alloc(256, 7));
  return Buffer.concat([ftyp, mdat, moov, ...(opts.fragmented ? [box("moof", Buffer.alloc(16))] : [])]);
}

/** WebM mínimo con Segment > Info > Duration (ms con la escala por defecto); null = sin duración. */
export function testWebm(seconds: number | null): Buffer {
  const el = (id: number[], body: Buffer) => Buffer.concat([Buffer.from(id), Buffer.from([0x01, 0, 0, 0, 0, 0, 0, body.length]), body]);
  const ebml = el([0x1a, 0x45, 0xdf, 0xa3], Buffer.from([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d])); // DocType webm
  const info: Buffer[] = [el([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40]))]; // TimecodeScale 1 000 000
  if (seconds !== null) {
    const d = Buffer.alloc(8);
    d.writeDoubleBE(seconds * 1000);
    info.push(el([0x44, 0x89], d));
  }
  const cluster = el([0x1f, 0x43, 0xb6, 0x75], Buffer.alloc(64, 3));
  const segment = el([0x18, 0x53, 0x80, 0x67], Buffer.concat([el([0x15, 0x49, 0xa9, 0x66], Buffer.concat(info)), cluster]));
  return Buffer.concat([ebml, segment]);
}
