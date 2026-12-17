import { readFile, route, readForm } from "@/server/http/route";
import { MAX_VIDEO_BYTES } from "@/server/modules/media";
import { uploadSpaceMedia } from "@/server/modules/space";

/** Sube una foto, GIF o vídeo para el Space: multipart con el campo "file". */
export const POST = route("user", async (req, { viewer }) => {
  const form = await readForm(req);
  const file = await readFile(form, "file", MAX_VIDEO_BYTES, "El archivo debe pesar menos de 20 MB (las fotos, menos de 10 MB)");
  return uploadSpaceMedia(viewer!, file);
});
