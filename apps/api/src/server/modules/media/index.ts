/**
 * Módulo media: imágenes de perfil y de publicaciones.
 * Valida el tipo real del archivo, redimensiona con sharp, convierte a WebP
 * (sin metadatos) y sube a un bucket S3 PRIVADO. En la BD se guarda la ruta;
 * al servirla se genera una URL firmada y temporal.
 * Procesa la cola storage_deletions (archivos huérfanos).
 */
import { randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteBucketPolicyCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import sharp from "sharp";
import { db } from "../../core/db";
import { env } from "../../core/env";
import { AppError } from "../../core/errors";
import { securityLog } from "../../core/log";

export type ImageKind = "avatar" | "banner" | "post";

const MAX_INPUT_BYTES = 10 * 1024 * 1024;
/** 25 Mpx (p. ej. 5000×5000): frena las "bombas de descompresión". */
const MAX_INPUT_PIXELS = 25_000_000;

const SIZES: Record<ImageKind, { width: number; height?: number; fit: "cover" | "inside" }> = {
  avatar: { width: 400, height: 400, fit: "cover" },
  banner: { width: 1600, height: 600, fit: "cover" },
  post: { width: 1600, fit: "inside" },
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
export async function processImage(input: Buffer, kind: ImageKind): Promise<{ data: Buffer; width: number; height: number }> {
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
    const size = SIZES[kind];
    const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false, failOn: "error" })
      .rotate() // respeta la orientación EXIF
      .resize({ width: size.width, height: size.height, fit: size.fit, withoutEnlargement: size.fit === "inside" })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true }); // sharp descarta los metadatos (ubicación, cámara)
    return { data, width: info.width, height: info.height };
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("VALIDATION", "El archivo no es una imagen válida", undefined, { cause: e });
  }
}

/** Procesa y sube una imagen. Devuelve la ruta a guardar en la BD y sus medidas. */
export async function uploadImage(kind: ImageKind, ownerId: string, input: Buffer): Promise<{ path: string; width: number; height: number }> {
  const img = await processImage(input, kind);
  await ensureBucket();
  const path = `${kind}s/${ownerId}/${randomUUID()}.webp`;
  await s3().send(
    new PutObjectCommand({
      Bucket: env().S3_BUCKET,
      Key: path,
      Body: img.data,
      ContentType: "image/webp",
      CacheControl: "private, max-age=3600",
      ContentDisposition: "inline",
    }),
  );
  return { path, width: img.width, height: img.height };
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
  if (!/^(avatars|banners|posts)\/[0-9a-f-]+\/[0-9a-f-]+\.webp$/i.test(path)) {
    securityLog("warn", "unexpected_storage_path", { path });
    return null;
  }
  const signingDate = new Date(Math.floor(Date.now() / URL_BUCKET_MS) * URL_BUCKET_MS);
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: path }), {
    expiresIn: URL_TTL_SECONDS,
    signingDate,
  });
}

/** Firma varias rutas a la vez (mantiene el orden). */
export function publicUrls(paths: (string | null | undefined)[]): Promise<(string | null)[]> {
  return Promise.all(paths.map((p) => publicUrl(p)));
}

/** Borra del almacenamiento los archivos encolados (lo ejecuta el worker). */
export async function processStorageDeletions(batch = 100): Promise<number> {
  const rows = await db().selectFrom("storage_deletions").select("path").orderBy("queued_at").limit(batch).execute();
  let done = 0;
  for (const { path } of rows) {
    try {
      await s3().send(new DeleteObjectCommand({ Bucket: env().S3_BUCKET, Key: path }));
      await db().deleteFrom("storage_deletions").where("path", "=", path).execute();
      done++;
    } catch {
      // Se reintenta en la siguiente pasada
    }
  }
  return done;
}

/** Borra un archivo que se subió pero no llegó a usarse (por ejemplo, si falló la transacción). */
export async function discardUpload(path: string): Promise<void> {
  await db().insertInto("storage_deletions").values({ path }).onConflict((oc) => oc.doNothing()).execute();
}
