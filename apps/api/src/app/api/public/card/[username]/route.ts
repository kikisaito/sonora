import { publicCard } from "@/server/modules/users";
import { requestMeta, route } from "@/server/http/route";

/** Tarjeta pública mínima de un perfil PÚBLICO (vista previa de los enlaces /@usuario). */
export const GET = route<{ username: string }>("public", async (req, { params }) => publicCard(params.username, requestMeta(req).ip));
