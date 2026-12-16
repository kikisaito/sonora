import { z } from "zod";
import { setBackdrop } from "@/server/modules/space";
import { readJson, route } from "@/server/http/route";

/** Fondo detrás de la tarjeta de mi perfil: degradado, foto, vídeo o GIF (kind = "none" lo quita). */
export const PUT = route("user", async (req, { viewer }) => ({
  backdrop: await setBackdrop(viewer!, (await readJson(req, z.record(z.string(), z.unknown()))) as never),
}));
