import { listGenres } from "@/server/modules/catalog";
import { route } from "@/server/http/route";

export const GET = route("public", async () => ({ genres: await listGenres() }));
