/**
 * Vídeos de teléfonos, apps y navegadores (v3.6.2): marcas de MP4 variadas,
 * MP4 fragmentado y WebM sin duración en la cabecera. Se aceptan si duran 60 s
 * o menos según su contenido REAL (una cabecera que miente no cuela un vídeo largo).
 */
import { describe, expect, it } from "vitest";
import { mp4DurationSeconds, sniffVideoType, webmDurationSeconds } from "@/server/modules/media";
import { testMp4, testWebm } from "../helpers/images";

const box = (type: string, ...body: Buffer[]) => {
  const b = Buffer.concat(body);
  const h = Buffer.alloc(8);
  h.writeUInt32BE(8 + b.length, 0);
  h.write(type, 4, "latin1");
  return Buffer.concat([h, b]);
};
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const full = (v: number, flags: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(flags); b[0] = v; return b; };

/** MP4 fragmentado: moov sin duración + `frags` fragmentos de `perFrag` segundos (timescale 1000, 25 muestras). */
function fragMp4(frags: number, perFrag: number, opts: { declared?: number; perSample?: boolean } = {}): Buffer {
  const ts = 1000;
  const mvhd = box("mvhd", full(0, 0), u32(0), u32(0), u32(ts), u32(Math.round((opts.declared ?? 0) * ts)), Buffer.alloc(80));
  const tkhd = box("tkhd", full(0, 3), u32(0), u32(0), u32(1), Buffer.alloc(68));
  const mdhd = box("mdhd", full(0, 0), u32(0), u32(0), u32(ts), u32(0), Buffer.alloc(4));
  const trak = box("trak", tkhd, box("mdia", mdhd));
  const mvex = box("mvex", box("trex", full(0, 0), u32(1), u32(1), u32(0), u32(0), u32(0)));
  const moov = box("moov", mvhd, trak, mvex);
  const n = 25;
  const dur = Math.round((perFrag * ts) / n);
  const parts = [box("ftyp", Buffer.from("iso6"), u32(0), Buffer.from("iso6mp41")), moov];
  for (let i = 0; i < frags; i++) {
    const tfhd = opts.perSample ? box("tfhd", full(0, 0x020000), u32(1)) : box("tfhd", full(0, 0x08), u32(1), u32(dur));
    const tfdt = box("tfdt", full(1, 0), Buffer.from(new BigUint64Array([BigInt(i * perFrag * ts)]).buffer).reverse());
    const trun = opts.perSample
      ? box("trun", full(0, 0x100), u32(n), ...Array.from({ length: n }, () => u32(dur)))
      : box("trun", full(0, 0), u32(n));
    parts.push(box("moof", box("mfhd", full(0, 0), u32(i + 1)), box("traf", tfhd, tfdt, trun)), box("mdat", Buffer.alloc(64, 1)));
  }
  return Buffer.concat(parts);
}

/** WebM de grabación: sin Duration, Clusters de tamaño desconocido con SimpleBlocks cada 40 ms. */
function recordedWebm(seconds: number): Buffer {
  const unknown = Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  const el = (id: number[], body: Buffer) => Buffer.concat([Buffer.from(id), Buffer.from([0x01, 0, 0, 0, 0, 0, 0, body.length]), body]);
  const ebml = el([0x1a, 0x45, 0xdf, 0xa3], Buffer.from([0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]));
  const info = el([0x15, 0x49, 0xa9, 0x66], el([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40])));
  const clusters: Buffer[] = [];
  for (let c = 0; c * 5 < seconds; c++) {
    const blocks: Buffer[] = [];
    for (let t = 0; t < 5000 && c * 5000 + t <= seconds * 1000; t += 40) {
      const rel = Buffer.alloc(2);
      rel.writeInt16BE(t);
      blocks.push(el([0xa3], Buffer.concat([Buffer.from([0x81]), rel, Buffer.from([0x80]), Buffer.alloc(8, 9)])));
    }
    const tc = Buffer.alloc(4);
    tc.writeUInt32BE(c * 5000);
    clusters.push(Buffer.concat([Buffer.from([0x1f, 0x43, 0xb6, 0x75]), unknown, el([0xe7], tc), ...blocks]));
  }
  const segment = Buffer.concat([Buffer.from([0x18, 0x53, 0x80, 0x67]), unknown, info, ...clusters]);
  return Buffer.concat([ebml, segment]);
}

describe("marcas de MP4", () => {
  it("acepta marcas de teléfonos y apps y sigue reconociendo MOV", () => {
    for (const brand of ["iso8", "iso9", "3gp4", "3gp5", "mp42", "M4VP", "XAVC", "CAEP"]) expect(sniffVideoType(testMp4(5, brand)), brand).toBe("mp4");
    expect(sniffVideoType(testMp4(5, "qt  "))).toBe("mov");
  });
  it("las imágenes HEIC/AVIF y las marcas basura no pasan por vídeo", () => {
    for (const brand of ["heic", "mif1", "avif"]) expect(sniffVideoType(testMp4(5, brand)), brand).toBeNull();
    expect(sniffVideoType(testMp4(5, "\u0000\u0001ab"))).toBeNull();
  });
});

describe("MP4 fragmentado", () => {
  it("calcula la duración real con los fragmentos (duración por defecto o por muestra)", () => {
    expect(mp4DurationSeconds(fragMp4(6, 5))).toBeCloseTo(30, 0);
    expect(mp4DurationSeconds(fragMp4(4, 5, { perSample: true }))).toBeCloseTo(20, 0);
  });
  it("una cabecera que dice 10 s no cuela 90 s de fragmentos", () => {
    expect(mp4DurationSeconds(fragMp4(18, 5, { declared: 10 }))).toBeGreaterThan(60);
  });
  it("sin fragmentos legibles se sigue rechazando", () => {
    expect(mp4DurationSeconds(testMp4(5, "isom", { fragmented: true }))).toBeNull();
  });
});

describe("WebM de grabación", () => {
  it("sin Duration en la cabecera se calcula con los bloques", () => {
    expect(webmDurationSeconds(recordedWebm(12))).toBeCloseTo(12, 0);
    expect(webmDurationSeconds(recordedWebm(75))).toBeGreaterThan(60);
  });
  it("con Duration sigue igual y sin bloques ni duración, null", () => {
    expect(webmDurationSeconds(testWebm(20))).toBeCloseTo(20);
    expect(webmDurationSeconds(testWebm(null))).toBeNull();
  });
});

describe("archivos truncados o manipulados (fuzzing v3.8)", () => {
  it("un WebM cortado a mitad de un bloque no lanza: da su duración parcial o null", () => {
    const full = recordedWebm(12);
    for (const cut of [10, 40, 77, 200, full.length - 3, full.length - 1]) {
      expect(() => webmDurationSeconds(full.subarray(0, cut))).not.toThrow();
    }
  });
  it("tamaños de caja imposibles en MP4 y WebM: null, nunca una excepción", () => {
    const mp4 = testMp4(12);
    mp4.writeUInt32BE(0xffffffff, 0);
    expect(mp4DurationSeconds(mp4)).toBeNull();
    const webm = testWebm(20);
    webm.fill(0xff, 20, 28);
    expect(() => webmDurationSeconds(webm)).not.toThrow();
  });
});
