import { AppError } from "@/server/core/errors";
import { createPost } from "@/server/modules/posts";
import { readFile, readImage, route, readForm } from "@/server/http/route";
import { MAX_VIDEO_BYTES } from "@/server/modules/media";

/** Publicar: multipart con un campo "data" (JSON) y, opcionalmente, una imagen "image" o un vídeo "video". */
export const POST = route("user", async (req, { viewer }) => {
  const form = await readForm(req);
  const raw = form.get("data");
  if (typeof raw !== "string") throw new AppError("VALIDATION", "Faltan los datos de la publicación");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AppError("VALIDATION", "Datos de la publicación inválidos");
  }
  const video = form.get("video") ? await readFile(form, "video", MAX_VIDEO_BYTES, "El vídeo debe pesar menos de 20 MB") : null;
  return createPost(viewer!, data as never, await readImage(form, "image", false), video);
});
