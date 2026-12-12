import { listReports } from "@/server/modules/moderation";
import { query, route } from "@/server/http/route";

export const GET = route("staff", async (_req, { viewer, url }) => {
  const q = query(url);
  const status = q.get("status");
  return listReports(viewer!, {
    status: status === "resolved" || status === "dismissed" ? status : "pending",
    cursor: q.cursor,
    limit: q.limit,
  });
});
