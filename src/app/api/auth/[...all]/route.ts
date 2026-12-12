import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/modules/auth";

// Todas las rutas de Better Auth: /api/auth/sign-up/email, /api/auth/sign-in/social, etc.
// La instancia se crea en la primera petición, no al compilar: así `next build`
// no necesita los secretos, y en producción la configuración se valida al
// arrancar el servidor (se niega a funcionar con secretos de ejemplo).
const handlers = () => toNextJsHandler(auth().handler);

export const GET = (req: Request) => handlers().GET(req);
export const POST = (req: Request) => handlers().POST(req);
