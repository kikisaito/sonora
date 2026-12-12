import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/modules/auth";

// Todas las rutas de Better Auth: /api/auth/sign-up/email, /api/auth/sign-in/social, etc.
export const { GET, POST } = toNextJsHandler(auth().handler);
