import { search, type SearchType } from "@/server/modules/search";
import { query, route } from "@/server/http/route";

const TYPES = new Set<SearchType>(["songs", "artists", "users", "hashtags", "posts"]);

export const GET = route("user", async (_req, { viewer, url }) => {
  const q = query(url);
  const types = (q.get("types") ?? "").split(",").filter((t): t is SearchType => TYPES.has(t as SearchType));
  return search(viewer!, q.get("q") ?? "", { types, limit: q.limit });
});
