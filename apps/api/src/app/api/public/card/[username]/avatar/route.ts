import { publicAvatarPng } from "@/server/modules/users";
import { requestMeta, route } from "@/server/http/route";

/** Foto de un perfil PÚBLICO en PNG para la vista previa de los enlaces. 204 = sin foto. */
export const GET = route<{ username: string }>("public", async (req, { params }) => {
  const png = await publicAvatarPng(params.username, requestMeta(req).ip);
  if (!png) return new Response(null, { status: 204 });
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=600", "x-content-type-options": "nosniff" } });
});
