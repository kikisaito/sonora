import { exportMyData } from "@/server/modules/privacy";
import { requestMeta, route } from "@/server/http/route";

/** Derecho de Acceso: descarga en JSON de todos mis datos personales. */
export const GET = route("user", async (req, { viewer }) => {
  const data = await exportMyData(viewer!, requestMeta(req));
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "content-disposition": `attachment; filename="sonora-mis-datos-${day}.json"`,
    },
  });
});
