import { listNewMembers } from "@/server/modules/metrics";
import { query, route } from "@/server/http/route";

/** Quién se ha unido (nombre, @usuario y fecha): solo la cuenta dueña. */
export const GET = route("staff", async (_req, { viewer, url }) => listNewMembers(viewer, query(url).cursor, query(url).limit));
