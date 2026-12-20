import { discoverTracks } from "@/server/modules/catalog";
import { route } from "@/server/http/route";

/** Éxitos del proveedor para rellenar Explorar cuando hay pocas publicaciones. */
export const GET = route("user", async (_req, { viewer }) => ({ tracks: await discoverTracks(viewer!) }));
