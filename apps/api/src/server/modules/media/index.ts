/**
 * Módulo media: imágenes de perfil y de publicaciones, y fotos, GIFs y
 * vídeos del Space.
 * Valida el tipo real del archivo, redimensiona con sharp, convierte a WebP
 * (sin metadatos; los GIF quedan como WebP animado) y sube a un bucket S3
 * PRIVADO. Los vídeos no se recodifican: se valida su contenedor, peso y
 * duración. En la BD se guarda la ruta;
 * al servirla se genera una URL firmada y temporal.
 * Procesa la cola storage_deletions (archivos huérfanos).
 */
import { sql } from "kysely";
import { randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteBucketPolicyCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { db } from "../../core/db";
import { env } from "../../core/env";
import { AppError } from "../../core/errors";
import { fetchImage } from "../../core/http-client";
import { securityLog } from "../../core/log";

export type ImageKind = "avatar" | "banner" | "post" | "space";

const MAX_INPUT_BYTES = 10 * 1024 * 1024;
/** 25 Mpx (p. ej. 5000×5000): frena las "bombas de descompresión". */
const MAX_INPUT_PIXELS = 25_000_000;
/** Animaciones: como mucho 300 fotogramas y 150 Mpx entre todos. */
const MAX_FRAMES = 300;
const MAX_ANIMATED_PIXELS = 150_000_000;
/** Animaciones más estrechas: pesan mucho más que una foto. */
const ANIMATED_WIDTH = 720;

export const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 60;
/** Tipos que admiten animación (en avatar y banner se toma solo el primer fotograma). */
const ANIMATABLE: ReadonlySet<ImageKind> = new Set(["post", "space"]);

const SIZES: Record<ImageKind, { width: number; height?: number; fit: "cover" | "inside" }> = {
  avatar: { width: 400, height: 400, fit: "cover" },
  banner: { width: 1600, height: 600, fit: "cover" },
  post: { width: 1600, fit: "inside" },
  space: { width: 1600, fit: "inside" },
};

/** Las URLs firmadas se agrupan por hora: misma URL durante la hora → el navegador puede cachearla. */
const URL_BUCKET_MS = 3_600_000;
const URL_TTL_SECONDS = 2 * 3600;

let client: S3Client | undefined;
let bucketReady: Promise<void> | undefined;

function s3(): S3Client {
  if (!client) {
    const e = env();
    client = new S3Client({
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      // RustFS/MinIO/R2 usan rutas /bucket/clave; Railway y AWS, bucket.servidor
      forcePathStyle: e.S3_URL_STYLE === "path",
      credentials: { accessKeyId: e.S3_ACCESS_KEY, secretAccessKey: e.S3_SECRET_KEY },
    });
  }
  return client;
}

/** Crea el bucket si no existe y se asegura de que sea PRIVADO (sin política de lectura pública). */
function ensureBucket(): Promise<void> {
  bucketReady ??= (async () => {
    const Bucket = env().S3_BUCKET;
    try {
      await s3().send(new HeadBucketCommand({ Bucket }));
    } catch {
      await s3().send(new CreateBucketCommand({ Bucket }));
    }
    await s3().send(new DeleteBucketPolicyCommand({ Bucket })).catch(() => undefined);
  })().catch((e) => {
    bucketReady = undefined;
    throw e;
  });
  return bucketReady;
}

/** Detecta el formato por sus primeros bytes ("magic numbers"), sin fiarse de la extensión ni del tipo declarado. */
export function sniffImageType(buf: Buffer): "jpeg" | "png" | "webp" | "gif" | "avif" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.toString("ascii", 0, 6) === "GIF87a" || buf.toString("ascii", 0, 6) === "GIF89a") return "gif";
  if (buf.toString("ascii", 4, 8) === "ftyp" && /^(avif|avis|mif1|heic|heix)$/.test(buf.toString("ascii", 8, 12))) return "avif";
  return null;
}

/** Valida y transforma la imagen. Lanza VALIDATION si no es una imagen aceptable. */
export async function processImage(input: Buffer, kind: ImageKind): Promise<{ data: Buffer; width: number; height: number; animated: boolean }> {
  if (input.byteLength === 0 || input.byteLength > MAX_INPUT_BYTES) {
    throw new AppError("VALIDATION", "La imagen debe pesar menos de 10 MB");
  }
  // SVG, HTML, PDF y cualquier otra cosa se rechazan antes de llegar a sharp
  if (!sniffImageType(input)) throw new AppError("VALIDATION", "Formato no admitido: usa JPG, PNG, WebP, AVIF o GIF");

  try {
    const meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
    if (!meta.width || !meta.height || meta.width * meta.height > MAX_INPUT_PIXELS) {
      throw new AppError("VALIDATION", "La imagen es demasiado grande (máximo 25 megapíxeles)");
    }
    const frames = meta.pages ?? 1;
    const animated = frames > 1 && ANIMATABLE.has(kind);
    if (animated) {
      // meta.height de una animación es la de un fotograma; pageHeight si sharp la da
      const frameHeight = meta.pageHeight ?? meta.height;
      if (frames > MAX_FRAMES || meta.width * frameHeight * frames > MAX_ANIMATED_PIXELS) {
        throw new AppError("VALIDATION", `La animación es demasiado larga o grande (máximo ${MAX_FRAMES} fotogramas)`);
      }
      const { data, info } = await sharp(input, { animated: true, limitInputPixels: MAX_ANIMATED_PIXELS, failOn: "error" })
        .resize({ width: ANIMATED_WIDTH, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 75, effort: 4 })
        .toBuffer({ resolveWithObject: true });
      return { data, width: info.width, height: info.pageHeight ?? info.height, animated: true };
    }
    const size = SIZES[kind];
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false, failOn: "error" })
      .rotate() // respeta la orientación EXIF
      .resize({ width: size.width, height: size.height, fit: size.fit, withoutEnlargement: size.fit === "inside" })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true }); // sharp descarta los metadatos (ubicación, cámara)
    return { data, width: info.width, height: info.height, animated: false };
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("VALIDATION", "El archivo no es una imagen válida", undefined, { cause: e });
  }
}

/** Procesa y sube una imagen. Devuelve la ruta a guardar en la BD y sus medidas. */
export async function uploadImage(kind: ImageKind, ownerId: string, input: Buffer): Promise<{ path: string; width: number; height: number; animated: boolean; bytes: number }> {
  const img = await processImage(input, kind);
  const path = `${kind === "space" ? "space" : `${kind}s`}/${ownerId}/${randomUUID()}.webp`;
  await putObject(path, img.data, "image/webp");
  return { path, width: img.width, height: img.height, animated: img.animated, bytes: img.data.byteLength };
}

async function putObject(path: string, body: Buffer, contentType: string): Promise<void> {
  await ensureBucket();
  await s3().send(
    new PutObjectCommand({
      Bucket: env().S3_BUCKET,
      Key: path,
      Body: body,
      ContentType: contentType,
      CacheControl: "private, max-age=3600",
      ContentDisposition: "inline",
    }),
  );
}

// ───────────────────────── Vídeo ─────────────────────────

export type VideoType = "mp4" | "mov" | "webm";
const VIDEO_MIME: Record<VideoType, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

/** Contenedor de vídeo por sus primeros bytes. */
export function sniffVideoType(buf: Buffer): VideoType | null {
  try {
    return sniffVideoTypeUnsafe(buf);
  } catch {
    return null;
  }
}
function sniffVideoTypeUnsafe(buf: Buffer): VideoType | null {
  if (buf.length < 12) return null;
  if (buf.readUInt32BE(0) === 0x1a45dfa3) return "webm"; // EBML (WebM/Matroska)
  if (buf.toString("ascii", 4, 8) !== "ftyp") return null;
  const brand = buf.toString("latin1", 8, 12);
  if (!/^[\x20-\x7e]{4}$/.test(brand)) return null;
  if (brand === "qt  ") return "mov";
  // Imágenes HEIF/AVIF también usan ftyp: no son vídeo
  if (/^(heic|heix|heim|heis|mif1|msf1|avif|avis)$/.test(brand)) return null;
  // Cualquier otra marca (isom, iso2-9, mp41/42, avc1, 3gp4-6, M4V, dash, MSNV,
  // XAVC, CAEP…): la estructura y la duración se comprueban después. Antes solo
  // se aceptaban 9 marcas y se rechazaban vídeos válidos de teléfonos y apps.
  return "mp4";
}

/**
 * Duración en segundos de un MP4/MOV: la mayor entre la de la película (mvhd)
 * y la de cada pista (mdhd), para que una cabecera que miente no cuele un
 * vídeo largo. null si el archivo está mal formado, si dura 0 o si es un MP4
 * fragmentado (moof), cuya duración real no está en la cabecera.
 */
export function mp4DurationSeconds(buf: Buffer): number | null {
  // Defensa en profundidad (fuzzing v3.8): una entrada imprevista es «no válida», nunca un 500
  try {
    return mp4DurationUnsafe(buf);
  } catch {
    return null;
  }
}
function mp4DurationUnsafe(buf: Buffer): number | null {
  const children = (start: number, end: number): { type: string; body: number; end: number }[] | null => {
    const out: { type: string; body: number; end: number }[] = [];
    let off = start;
    while (off + 8 <= end) {
      let size = buf.readUInt32BE(off);
      let header = 8;
      if (size === 1) {
        if (off + 16 > end) return null;
        const big = buf.readBigUInt64BE(off + 8);
        if (big > BigInt(end - off)) return null;
        size = Number(big);
        header = 16;
      } else if (size === 0) size = end - off;
      if (size < header || off + size > end) return null;
      out.push({ type: buf.toString("latin1", off + 4, off + 8), body: off + header, end: off + size });
      off += size;
      if (out.length > 10_000) return null;
    }
    return out;
  };
  // Cajas de versión 0/1 con timescale y duration (mvhd y mdhd comparten el formato)
  const timed = (p: number, end: number): number | null => {
    const version = buf[p];
    if (version === 1) {
      if (p + 32 > end) return null;
      const timescale = buf.readUInt32BE(p + 20);
      const duration = Number(buf.readBigUInt64BE(p + 24));
      return timescale ? duration / timescale : null;
    }
    if (p + 20 > end) return null;
    const timescale = buf.readUInt32BE(p + 12);
    const duration = buf.readUInt32BE(p + 16);
    return timescale ? duration / timescale : null;
  };
  const top = children(0, buf.length);
  if (!top) return null;
  const moov = top.find((b) => b.type === "moov");
  if (!moov) return null;
  const inMoov = children(moov.body, moov.end);
  const mvhd = inMoov?.find((b) => b.type === "mvhd");
  if (!inMoov || !mvhd) return null;
  let seconds = timed(mvhd.body, mvhd.end);
  if (seconds === null) return null;
  // Por pista: id → timescale (para sumar fragmentos) y su duración declarada
  const timescales = new Map<number, number>();
  for (const trak of inMoov.filter((b) => b.type === "trak")) {
    const inTrak = children(trak.body, trak.end);
    const tkhd = inTrak?.find((b) => b.type === "tkhd");
    const mdia = inTrak?.find((b) => b.type === "mdia");
    const mdhd = mdia && children(mdia.body, mdia.end)?.find((b) => b.type === "mdhd");
    const d = mdhd ? timed(mdhd.body, mdhd.end) : null;
    if (d !== null) seconds = Math.max(seconds, d);
    if (tkhd && mdhd) {
      const v = buf[tkhd.body];
      const idAt = tkhd.body + (v === 1 ? 20 : 12);
      const tsAt = mdhd.body + (buf[mdhd.body] === 1 ? 20 : 12);
      if (idAt + 4 <= tkhd.end && tsAt + 4 <= mdhd.end) timescales.set(buf.readUInt32BE(idAt), buf.readUInt32BE(tsAt));
    }
  }
  // MP4 fragmentado (moof): la cabecera no trae la duración real; se calcula
  // con los fragmentos (inicio de cada uno + duración de sus muestras). Antes
  // se rechazaba como «dañado», y es el formato de muchas descargas y móviles.
  const moofs = top.filter((b) => b.type === "moof");
  if (moofs.length || inMoov.some((b) => b.type === "mvex")) {
    const frag = fragmentedSeconds(buf, moofs, inMoov, timescales, children);
    if (frag === null) return null;
    seconds = Math.max(seconds, frag);
  }
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

type Mp4Box = { type: string; body: number; end: number };
/** Duración de un MP4 fragmentado: el final más tardío de sus fragmentos (tfdt + muestras de trun). */
function fragmentedSeconds(
  buf: Buffer,
  moofs: Mp4Box[],
  inMoov: Mp4Box[],
  timescales: Map<number, number>,
  children: (start: number, end: number) => Mp4Box[] | null,
): number | null {
  // Duración por defecto de cada pista (mvex > trex)
  const trexDefault = new Map<number, number>();
  const mvex = inMoov.find((b) => b.type === "mvex");
  for (const trex of (mvex && children(mvex.body, mvex.end)?.filter((b) => b.type === "trex")) || []) {
    if (trex.body + 16 <= trex.end) trexDefault.set(buf.readUInt32BE(trex.body + 4), buf.readUInt32BE(trex.body + 12));
  }
  let best = 0;
  let samples = 0;
  for (const moof of moofs) {
    for (const traf of children(moof.body, moof.end)?.filter((b) => b.type === "traf") ?? []) {
      const inTraf = children(traf.body, traf.end);
      const tfhd = inTraf?.find((b) => b.type === "tfhd");
      if (!inTraf || !tfhd || tfhd.body + 8 > tfhd.end) return null;
      const tfFlags = buf.readUIntBE(tfhd.body + 1, 3);
      const trackId = buf.readUInt32BE(tfhd.body + 4);
      let p = tfhd.body + 8;
      if (tfFlags & 0x01) p += 8; // base_data_offset
      if (tfFlags & 0x02) p += 4; // sample_description_index
      let defaultDur = trexDefault.get(trackId) ?? 0;
      if (tfFlags & 0x08) {
        if (p + 4 > tfhd.end) return null;
        defaultDur = buf.readUInt32BE(p);
      }
      const tfdt = inTraf.find((b) => b.type === "tfdt");
      let start = 0;
      if (tfdt) {
        if (buf[tfdt.body] === 1) start = tfdt.body + 12 <= tfdt.end ? Number(buf.readBigUInt64BE(tfdt.body + 4)) : 0;
        else start = tfdt.body + 8 <= tfdt.end ? buf.readUInt32BE(tfdt.body + 4) : 0;
      }
      let total = 0;
      for (const trun of inTraf.filter((b) => b.type === "trun")) {
        if (trun.body + 8 > trun.end) return null;
        const f = buf.readUIntBE(trun.body + 1, 3);
        const count = buf.readUInt32BE(trun.body + 4);
        samples += count;
        if (samples > 5_000_000) return null;
        let q = trun.body + 8;
        if (f & 0x01) q += 4; // data_offset
        if (f & 0x04) q += 4; // first_sample_flags
        const per = (f & 0x100 ? 4 : 0) + (f & 0x200 ? 4 : 0) + (f & 0x400 ? 4 : 0) + (f & 0x800 ? 4 : 0);
        if (!(f & 0x100)) total += count * defaultDur;
        else {
          if (q + count * per > trun.end) return null;
          for (let i = 0; i < count; i++) total += buf.readUInt32BE(q + i * per);
        }
      }
      const ts = timescales.get(trackId);
      if (!ts) return null;
      best = Math.max(best, (start + total) / ts);
    }
  }
  return best > 0 ? best : null;
}

/**
 * Duración en segundos de un WebM (Segment > Info > Duration × TimecodeScale).
 * null si no la declara (por ejemplo, grabaciones en directo) o está mal formado.
 */
export function webmDurationSeconds(buf: Buffer): number | null {
  try {
    return webmDurationUnsafe(buf);
  } catch {
    return null;
  }
}
function webmDurationUnsafe(buf: Buffer): number | null {
  const vint = (off: number, keepMarker: boolean): { value: number; len: number; unknown: boolean } | null => {
    if (off >= buf.length) return null;
    const first = buf[off]!;
    let len = 1;
    while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
    if (len > 8 || off + len > buf.length) return null;
    let value = keepMarker ? first : first & (0xff >> len);
    let allOnes = value === 0xff >> len;
    for (let i = 1; i < len; i++) {
      value = value * 256 + buf[off + i]!;
      if (buf[off + i] !== 0xff) allOnes = false;
    }
    return { value, len, unknown: !keepMarker && allOnes };
  };
  const walk = (start: number, end: number, visit: (id: number, body: number, end: number) => boolean | void): void => {
    let off = start;
    let guard = 0;
    while (off < end && guard++ < 10_000) {
      const id = vint(off, true);
      if (!id) return;
      const size = vint(off + id.len, false);
      if (!size) return;
      const body = off + id.len + size.len;
      const stop = size.unknown ? end : Math.min(end, body + size.value);
      if (body > end) return;
      if (visit(id.value, body, stop) === true) return;
      if (size.unknown) return;
      off = stop;
    }
  };
  let seconds: number | null = null;
  walk(0, buf.length, (id, body, end) => {
    if (id !== 0x18538067) return; // Segment
    walk(body, end, (cid, cbody, cend) => {
      if (cid === 0x1f43b675) return true; // Cluster: la cabecera ya pasó
      if (cid !== 0x1549a966) return; // Info
      let scale = 1_000_000;
      let duration: number | null = null;
      walk(cbody, cend, (iid, ibody, iend) => {
        const n = iend - ibody;
        if (iid === 0x2ad7b1 && n >= 1 && n <= 8) scale = buf.readUIntBE(ibody, Math.min(n, 6));
        if (iid === 0x4489) duration = n === 4 ? buf.readFloatBE(ibody) : n === 8 ? buf.readDoubleBE(ibody) : null;
      });
      if (duration !== null) seconds = (duration * scale) / 1e9;
      return true;
    });
    return true;
  });
  // Duración real según los bloques (las grabaciones del navegador no declaran
  // Duration). Se toma la mayor: una cabecera que miente no cuela un vídeo largo.
  const fromBlocks = webmBlocksSeconds(buf, vint);
  const declared = seconds !== null && Number.isFinite(seconds) && (seconds as number) > 0 ? (seconds as number) : null;
  const best = Math.max(declared ?? 0, fromBlocks ?? 0);
  return best > 0 ? best : null;
}

/**
 * Recorre el Segment de un WebM en plano (funciona con Clusters de tamaño
 * desconocido, típicos de MediaRecorder) y devuelve el final del último bloque:
 * Timecode del Cluster + tiempo relativo del bloque (+ BlockDuration).
 */
function webmBlocksSeconds(buf: Buffer, vint: (off: number, keepMarker: boolean) => { value: number; len: number; unknown: boolean } | null): number | null {
  const SEGMENT = 0x18538067, INFO = 0x1549a966, SCALE = 0x2ad7b1, CLUSTER = 0x1f43b675, TIMECODE = 0xe7;
  const SIMPLE = 0xa3, GROUP = 0xa0, BLOCK = 0xa1, BLOCK_DUR = 0x9b;
  let off = 0;
  let scale = 1_000_000;
  let cluster = 0;
  let maxTicks = -1;
  let lastBlock = 0;
  let steps = 0;
  while (off < buf.length && steps++ < 3_000_000) {
    const id = vint(off, true);
    if (!id) break;
    const size = vint(off + id.len, false);
    if (!size) break;
    const body = off + id.len + size.len;
    if (body > buf.length) break;
    // Un elemento que dice ser más largo que el archivo (truncado o manipulado)
    // se recorta al final del archivo: nunca se lee fuera del búfer
    const end = size.unknown ? buf.length : Math.min(buf.length, body + size.value);
    // Contenedores: se entra en ellos (sus hijos van seguidos)
    if (id.value === SEGMENT || id.value === CLUSTER || id.value === GROUP || id.value === INFO) {
      off = body;
      continue;
    }
    if (size.unknown) break;
    const n = end - body;
    if (id.value === SCALE && n >= 1 && n <= 6) scale = buf.readUIntBE(body, n) || 1_000_000;
    else if (id.value === TIMECODE && n >= 1 && n <= 6) cluster = buf.readUIntBE(body, n);
    else if ((id.value === SIMPLE || id.value === BLOCK) && n >= 4) {
      const track = vint(body, false);
      if (track && body + track.len + 2 <= end) {
        lastBlock = cluster + buf.readInt16BE(body + track.len);
        maxTicks = Math.max(maxTicks, lastBlock);
      }
    } else if (id.value === BLOCK_DUR && n >= 1 && n <= 6) {
      maxTicks = Math.max(maxTicks, lastBlock + buf.readUIntBE(body, n));
    }
    off = end;
  }
  if (maxTicks <= 0) return null;
  const s = (maxTicks * scale) / 1e9;
  return Number.isFinite(s) && s > 0 ? s : null;
}

/**
 * Borra los metadatos de un MP4/MOV (ubicación GPS, modelo del teléfono,
 * fecha…): las cajas udta y meta de moov y de cada pista se convierten en
 * cajas "free" del mismo tamaño con el contenido a cero. Así no cambia
 * ningún desplazamiento del archivo y el vídeo se sigue reproduciendo igual.
 * Devuelve cuántas cajas limpió.
 */
export function scrubMp4Metadata(buf: Buffer): number {
  let scrubbed = 0;
  try {
    scrubWalk();
  } catch {
    // Archivo mal formado: se queda con lo que se limpió (luego se rechaza por su duración)
  }
  return scrubbed;
  function scrubWalk() {
  const walk = (start: number, end: number, depth: number) => {
    let off = start;
    while (off + 8 <= end) {
      let size = buf.readUInt32BE(off);
      let header = 8;
      if (size === 1) {
        if (off + 16 > end) return;
        size = Number(buf.readBigUInt64BE(off + 8));
        header = 16;
      } else if (size === 0) size = end - off;
      if (size < header || off + size > end) return;
      const type = buf.toString("latin1", off + 4, off + 8);
      if (type === "udta" || type === "meta") {
        buf.write("free", off + 4, "latin1");
        buf.fill(0, off + header, off + size);
        scrubbed++;
      } else if (depth < 3 && (type === "moov" || type === "trak")) {
        walk(off + header, off + size, depth + 1);
      }
      off += size;
    }
  };
    walk(0, buf.length, 0);
  }
}

/** Valida un vídeo (contenedor, peso y, en MP4/MOV, duración), le quita los metadatos y lo sube. */
export async function uploadVideo(ownerId: string, input: Buffer): Promise<{ path: string; mime: string; bytes: number }> {
  if (input.byteLength === 0 || input.byteLength > MAX_VIDEO_BYTES) {
    throw new AppError("VALIDATION", "El vídeo debe pesar menos de 20 MB");
  }
  const type = sniffVideoType(input);
  if (!type) throw new AppError("VALIDATION", "Formato de vídeo no admitido: usa MP4, MOV o WebM");
  // La duración se comprueba en todos los formatos: un WebM sin duración no se acepta
  const seconds = type === "webm" ? webmDurationSeconds(input) : mp4DurationSeconds(input);
  if (seconds === null) {
    throw new AppError("VALIDATION", type === "webm" ? "No se pudo leer la duración del WebM: prueba con un MP4" : "El vídeo está dañado o incompleto");
  }
  if (seconds > MAX_VIDEO_SECONDS) throw new AppError("VALIDATION", `El vídeo puede durar como máximo ${MAX_VIDEO_SECONDS} segundos`);
  if (type !== "webm") scrubMp4Metadata(input);
  const path = `space/${ownerId}/${randomUUID()}.${type}`;
  await putObject(path, input, VIDEO_MIME[type]);
  return { path, mime: VIDEO_MIME[type], bytes: input.byteLength };
}

const SAFE_EXTERNAL = /^https:\/\/([a-z0-9-]+\.)*(googleusercontent\.com|dzcdn\.net|mzstatic\.com)\//i;

/**
 * URL para mostrar una imagen guardada: firmada y temporal (2 h) para las
 * nuestras; las externas (foto de Google) solo si son https de un dominio
 * conocido. `null` si no hay imagen o no es segura.
 */
export async function publicUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return SAFE_EXTERNAL.test(path) ? path : null;
  if (!/^((avatars|banners|posts)\/[0-9a-f-]+\/[0-9a-f-]+\.webp|space\/[0-9a-f-]+\/[0-9a-f-]+\.(webp|mp4|mov|webm))$/i.test(path)) {
    securityLog("warn", "unexpected_storage_path", { path });
    return null;
  }
  const signingDate = new Date(Math.floor(Date.now() / URL_BUCKET_MS) * URL_BUCKET_MS);
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: path }), {
    expiresIn: URL_TTL_SECONDS,
    signingDate,
  });
}

/**
 * Lee una foto de perfil guardada (solo avatares, máximo 3 MB). Sirve para que
 * la web la dibuje en la tarjeta para compartir desde su propio dominio: con la
 * URL firmada del almacenamiento (otro origen) el lienzo no se puede exportar.
 */
export async function readAvatar(path: string): Promise<Buffer | null> {
  // Foto de Google (cuentas que entraron con Google y no subieron otra): se
  // descarga con las protecciones de fetchImage y se vuelve a codificar a WebP
  // (así nunca se sirve tal cual algo de fuera)
  if (/^https:\/\//i.test(path)) {
    if (!/^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//i.test(path)) return null;
    const raw = await fetchImage(path, "google").catch(() => null);
    if (!raw || !sniffImageType(raw)) return null;
    return (await processImage(raw, "avatar").catch(() => null))?.data ?? null;
  }
  if (!/^avatars\/[0-9a-f-]+\/[0-9a-f-]+\.webp$/i.test(path)) return null;
  const res = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: path }));
  if (!res.Body || (res.ContentLength ?? 0) > 3 * 1024 * 1024) return null;
  const bytes = Buffer.from(await res.Body.transformToByteArray());
  return bytes.length <= 3 * 1024 * 1024 && sniffImageType(bytes) === "webp" ? bytes : null;
}

/** La foto de perfil en PNG de 400 × 400 (para la vista previa de los enlaces, que no siempre admiten WebP). */
export async function avatarPng(path: string): Promise<Buffer | null> {
  const webp = await readAvatar(path);
  if (!webp) return null;
  return sharp(webp).resize(400, 400, { fit: "cover" }).png({ compressionLevel: 8 }).toBuffer();
}

/** Firma varias rutas a la vez (mantiene el orden). */
export function publicUrls(paths: (string | null | undefined)[]): Promise<(string | null)[]> {
  return Promise.all(paths.map((p) => publicUrl(p)));
}

/**
 * Borra del almacenamiento los archivos encolados (lo ejecuta el worker).
 * Cada pasada RECLAMA su lote borrándolo de la cola de forma atómica
 * (FOR UPDATE SKIP LOCKED): con varios workers a la vez, cada archivo lo
 * procesa uno solo. Si el almacenamiento falla, el archivo vuelve a la cola.
 */
export async function processStorageDeletions(batch = 100): Promise<number> {
  const claimed = await sql<{ path: string }>`
    delete from storage_deletions
    where path in (select path from storage_deletions order by queued_at limit ${batch} for update skip locked)
    returning path`.execute(db());
  let done = 0;
  for (const { path } of claimed.rows) {
    try {
      await s3().send(new DeleteObjectCommand({ Bucket: env().S3_BUCKET, Key: path }));
      done++;
    } catch {
      // Se reintenta en la siguiente pasada
      await discardUpload(path).catch(() => undefined);
    }
  }
  return done;
}

/** Borra un archivo que se subió pero no llegó a usarse (por ejemplo, si falló la transacción). */
export async function discardUpload(path: string): Promise<void> {
  await db().insertInto("storage_deletions").values({ path }).onConflict((oc) => oc.doNothing()).execute();
}

// ───────────────────────── Copias de seguridad de la BD ─────────────────────────

/** backups/sonora-AAAAMMDDTHHMMSSZ.dump. Nunca se sirven: publicUrl no acepta esta ruta. */
/** Copias: .dump.enc (cifradas, desde el 16/12/2026) o .dump (las anteriores, hasta que caduquen). */
export const BACKUP_KEY_RE = /^backups\/sonora-\d{8}T\d{6}Z\.dump(\.enc)?$/;

/** Guarda una copia de la BD en el almacenamiento privado. */
export async function storeBackup(key: string, body: Buffer): Promise<void> {
  if (!BACKUP_KEY_RE.test(key)) throw new Error(`Nombre de copia no válido: ${key}`);
  await ensureBucket();
  await s3().send(new PutObjectCommand({ Bucket: env().S3_BUCKET, Key: key, Body: body, ContentType: "application/octet-stream" }));
}

/** Copias guardadas, de la más nueva a la más vieja. */
export async function listBackups(): Promise<{ key: string; at: Date; bytes: number }[]> {
  const out: { key: string; at: Date; bytes: number }[] = [];
  let token: string | undefined;
  do {
    const r = await s3().send(new ListObjectsV2Command({ Bucket: env().S3_BUCKET, Prefix: "backups/", ContinuationToken: token }));
    for (const o of r.Contents ?? []) if (o.Key && BACKUP_KEY_RE.test(o.Key)) out.push({ key: o.Key, at: o.LastModified ?? new Date(0), bytes: o.Size ?? 0 });
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  return out.sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function deleteBackup(key: string): Promise<void> {
  if (!BACKUP_KEY_RE.test(key)) throw new Error(`Nombre de copia no válido: ${key}`);
  await s3().send(new DeleteObjectCommand({ Bucket: env().S3_BUCKET, Key: key }));
}

// ───────────────────────── Color dominante ─────────────────────────

export interface DominantColor {
  hex: string;
  /** Tono 0–359, saturación y luminosidad 0–100 (HSL). */
  hue: number;
  sat: number;
  lum: number;
}

/** RGB (0–255) a HSL (tono 0–359, saturación y luminosidad 0–100). */
export function rgbToHsl(r: number, g: number, b: number): { hue: number; sat: number; lum: number } {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { hue: Math.round(h) % 360, sat: Math.round(Math.min(1, s) * 100), lum: Math.round(l * 100) };
}

/**
 * El color que una persona diría que «tiene» la portada. Se reduce a 48 × 48 y
 * se reparten los píxeles en 12 familias de tono (los de color) y 3 sin color
 * (oscuro, gris y claro). Gana la familia más grande, pero una de color le gana
 * a las neutras si ocupa al menos un 22 % (un disco negro con letras rojas «es
 * rojo»). El color es la media de los píxeles de la familia ganadora.
 */
export async function dominantColor(input: Buffer): Promise<DominantColor | null> {
  if (input.length > MAX_INPUT_BYTES) return null;
  // Tiempo límite por si una imagen rara atasca la decodificación; las de
  // un solo canal (grises) o con paleta pasan a sRGB para leer siempre RGB
  const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, pages: 1 })
    .timeout({ seconds: 5 })
    .resize(48, 48, { fit: "cover" })
    .flatten({ background: "#000000" })
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) return null;
  // 0–11: familias de tono (30° cada una); 12 oscuro, 13 gris, 14 claro
  const sums = Array.from({ length: 15 }, () => [0, 0, 0, 0]);
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const { hue, sat, lum } = rgbToHsl(r, g, b);
    const bin = lum < 14 ? 12 : lum > 90 ? 14 : sat < 22 ? 13 : Math.floor(((hue + 15) % 360) / 30);
    const s = sums[bin]!;
    s[0]! += r;
    s[1]! += g;
    s[2]! += b;
    s[3]! += 1;
  }
  const total = data.length / 3;
  const count = (i: number) => sums[i]![3]!;
  let best = 0;
  for (let i = 1; i < 15; i++) if (count(i) > count(best)) best = i;
  let chroma = 0;
  for (let i = 1; i < 12; i++) if (count(i) > count(chroma)) chroma = i;
  if (best >= 12 && count(chroma) >= total * 0.22) best = chroma;
  const [r, g, b, n] = sums[best]!;
  if (!n) return null;
  const avg = [r! / n, g! / n, b! / n].map((v) => Math.round(v));
  const hex = `#${avg.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  return { hex, ...rgbToHsl(avg[0]!, avg[1]!, avg[2]!) };
}

/**
 * Lee una imagen de publicación guardada (posts/… o space/…, WebP, máximo
 * 8 MB) para calcular su color. Nunca sale del servidor.
 */
export async function readPostImage(path: string): Promise<Buffer | null> {
  if (!/^(posts|space)\/[0-9a-f-]+\/[0-9a-f-]+\.webp$/i.test(path)) return null;
  const MAX = 8 * 1024 * 1024;
  const res = await s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: path }));
  if (!res.Body || (res.ContentLength ?? 0) > MAX) return null;
  const bytes = Buffer.from(await res.Body.transformToByteArray());
  return bytes.length <= MAX ? bytes : null;
}
