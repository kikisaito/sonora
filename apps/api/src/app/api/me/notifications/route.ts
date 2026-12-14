import { listNotifications } from "@/server/modules/notifications";
import { query, route } from "@/server/http/route";

export const GET = route("user", async (_req, { viewer, url }) => listNotifications(viewer!, query(url).cursor, query(url).limit));
