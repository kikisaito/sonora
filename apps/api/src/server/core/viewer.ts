import { AppError } from "./errors";

export type Role = "user" | "admin" | "dev";

/**
 * Quién hace la petición. Lo construye el módulo `auth` a partir de la
 * sesión y se pasa explícitamente a cada servicio: ningún servicio lee
 * cookies ni cabeceras por su cuenta.
 */
export interface Viewer {
  id: string;
  role: Role;
  /** true si ya eligió @usuario y géneros (onboarding completo) */
  onboarded: boolean;
  /** true si tiene la verificación en dos pasos activada */
  mfa?: boolean;
}

export function isStaff(v: Viewer): boolean {
  return v.role === "admin" || v.role === "dev";
}

/** Exige sesión y onboarding completo (requisito para usar la app). */
export function requireViewer(v: Viewer | null): Viewer {
  if (!v) throw new AppError("UNAUTHENTICATED", "Inicia sesión para continuar");
  if (!v.onboarded) throw new AppError("FORBIDDEN", "Completa tu perfil para continuar");
  return v;
}

/**
 * Exige rol de staff Y verificación en dos pasos activada. La BD lo vuelve a
 * comprobar (is_staff, can_moderate_user), así que un Viewer falsificado no
 * basta.
 */
export function requireStaff(v: Viewer | null): Viewer {
  const viewer = requireViewer(v);
  if (!isStaff(viewer)) throw new AppError("FORBIDDEN", "Solo para moderadores");
  if (!viewer.mfa) throw new AppError("FORBIDDEN", "Activa la verificación en dos pasos para usar las herramientas de moderación");
  return viewer;
}
