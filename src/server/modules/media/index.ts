/**
 * Módulo media: imágenes de perfil y de publicaciones.
 * Valida y redimensiona con sharp, convierte a WebP y sube a S3.
 * En la BD se guarda la RUTA, nunca la URL (así se puede cambiar de proveedor).
 * Procesa la cola storage_deletions (archivos huérfanos).
 */
import { randomUUID } from "node:crypto";
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import sharp from "sharp";
import { db } from "../../core/db";
import { env } from "../../core/env";
import { AppError } from "../../core/errors";

export type ImageKind = "avatar" | "banner" | "post";

const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
const ACCEPTED = new Set(["jpeg", "png", "webp", "avif", "gif", "heif"]);

const SIZES: Record<ImageKind, { width: number; height?: number; fit: "cover" | "inside" }> = {
  avatar: { width: 400, height: 400, fit: "cover" },
  banner: { width: 1600, height: 600, fit: "cover" },
  post: { width: 1600, fit: "inside" },
};

let client: S3Client | undefined;
let bucketReady: Promise<void> | undefined;

function s3(): S3Client {
  if (!client) {
    const e = env();
    client = new S3Client({
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      forcePathStyle: true, // RustFS/MinIO/R2 con rutas /bucket/clave
      credentials: { accessKeyId: e.S3_ACCESS_KEY, secretAccessKey: e.S3_SECRET_KEY },
    });
  }
  return client;
}

/** Crea el bucket si no existe y permite la lectura pública de las imágenes. */
function ensureBucket(): Promise<void> {
  bucketReady ??= (async () => {
    const Bucket = env().S3_BUCKET;
    try {
      await s3().send(new HeadBucketCommand({ Bucket }));
      return;
    } catch {
      await s3().send(new CreateBucketCommand({ Bucket }));
    }
    const policy = {
      Version: "2012-10-17",
      Statement: [{ Effect: "Allow", Principal: "*", Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${Bucket}/*`] }],
    };
    await s3().send(new PutBucketPolicyCommand({ Bucket, Policy: JSON.stringify(policy) }));
  })().catch((e) => {
    bucketReady = undefined;
    throw e;
  });
  return bucketReady;
}

/** Valida y transforma la imagen. Lanza VALIDATION si no es una imagen aceptable. */
export async function processImage(input: Buffer, kind: ImageKind): Promise<{ data: Buffer; width: number; height: number }> {
  if (input.byteLength === 0 || input.byteLength > MAX_INPUT_BYTES) {
    throw new AppError("VALIDATION", "La imagen debe pesar menos de 10 MB");
  }
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw new AppError("VALIDATION", "El archivo no es una imagen válida");
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) {
    throw new AppError("VALIDATION", "Formato no admitido: usa JPG, PNG, WebP, AVIF o GIF");
  }
  const size = SIZES[kind];
  const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
    .rotate() // respeta la orientación EXIF
    .resize({ width: size.width, height: size.height, fit: size.fit, withoutEnlargement: size.fit === "inside" })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true }); // sharp descarta los metadatos EXIF (ubicación, cámara)
  return { data, width: info.width, height: info.height };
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
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );
  return { path, width: img.width, height: img.height };
}

/** URL pública de una ruta guardada. Las URLs externas (foto de Google) se devuelven tal cual. */
export function publicUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  const e = env();
  const base = e.S3_PUBLIC_URL ?? `${e.S3_ENDPOINT.replace(/\/$/, "")}/${e.S3_BUCKET}`;
  return `${base}/${path}`;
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
