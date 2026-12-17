import { readFile, route, readForm } from "@/server/http/route";
import { MAX_VIDEO_BYTES } from "@/server/modules/media";
import { uploadPostMedia } from "@/server/modules/posts";

/** Sube una foto o un vídeo para el carrusel de una publicación (multipart, campo "file"). */
export const POST = route("user", async (req, { viewer }) => {
  const form = await readForm(req);
  return uploadPostMedia(viewer!, await readFile(form, "file", MAX_VIDEO_BYTES, "El archivo debe pesar menos de 20 MB"));
});
