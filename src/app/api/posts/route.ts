import { AppError } from "@/server/core/errors";
import { createPost } from "@/server/modules/posts";
import { readImage, route } from "@/server/http/route";

/** Publicar: multipart con un campo "data" (JSON) y una imagen opcional "image". */
export const POST = route("user", async (req, { viewer }) => {
  const form = await req.formData();
  const raw = form.get("data");
  if (typeof raw !== "string") throw new AppError("VALIDATION", "Faltan los datos de la publicación");
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new AppError("VALIDATION", "Datos de la publicación inválidos");
  }
  return createPost(viewer!, data as never, await readImage(form, "image", false));
});
