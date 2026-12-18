import { markTourSeen } from "@/server/modules/users";
import { route } from "@/server/http/route";

/** El recorrido guiado se terminó o se saltó: no se vuelve a abrir solo en ningún dispositivo. */
export const POST = route("user", async (_req, { viewer }) => {
  await markTourSeen(viewer!);
  return { ok: true };
});
