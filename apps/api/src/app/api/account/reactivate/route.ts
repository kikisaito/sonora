import { AppError } from "@/server/core/errors";
import { auth } from "@/server/modules/auth";
import { reactivateAccount } from "@/server/modules/users";
import { route } from "@/server/http/route";

/**
 * Recuperar una cuenta desactivada (dentro de 30 días). Una cuenta
 * desactivada no tiene Viewer, así que se usa la sesión de Better Auth.
 */
export const POST = route("public", async (req) => {
  const session = await auth().api.getSession({ headers: req.headers });
  if (!session) throw new AppError("UNAUTHENTICATED", "Inicia sesión para continuar");
  if (!(await reactivateAccount(session.user.id))) throw new AppError("NOT_FOUND", "La cuenta ya no se puede recuperar");
  return { ok: true };
});
