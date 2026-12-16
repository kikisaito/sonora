import { avatarImage } from "@/server/modules/users";
import { route } from "@/server/http/route";

/** La foto de perfil (WebP) servida desde la propia Sonora, para la tarjeta de compartir. 204 = sin foto. */
export const GET = route<{ username: string }>("user", async (_req, { viewer, params }) => {
  const img = await avatarImage(viewer!, params.username);
  if (!img) return new Response(null, { status: 204 });
  return new Response(new Uint8Array(img), {
    headers: { "content-type": "image/webp", "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" },
  });
});
