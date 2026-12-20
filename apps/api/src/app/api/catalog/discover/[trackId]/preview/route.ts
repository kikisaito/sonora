import { discoverPreview } from "@/server/modules/catalog";
import { route } from "@/server/http/route";

/** Vista previa de un éxito de Explorar, al pulsar «Escuchar». */
export const GET = route<{ trackId: string }>("user", async (_req, { viewer, params }) => discoverPreview(viewer!, params.trackId));
