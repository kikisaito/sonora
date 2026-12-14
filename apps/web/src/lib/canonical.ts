/**
 * Dirección única de la web. Si CANONICAL_URL está definida (producción), quien
 * entre por otra dirección de Vercel (*.vercel.app) se manda a la propia con
 * 308, conservando la ruta y la consulta. Las sesiones, Google y las passkeys
 * solo valen en la dirección propia.
 */
export function canonicalRedirect(
  url: URL,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const target = env.CANONICAL_URL;
  if (!target) return null;
  let canonical: URL;
  try {
    canonical = new URL(target);
  } catch {
    return null;
  }
  if (
    url.hostname === canonical.hostname ||
    !url.hostname.endsWith(".vercel.app")
  )
    return null;
  // La ruta nunca cambia el host: "//otro.sitio" no puede convertirse en otro destino
  const path = "/" + url.pathname.replace(/^\/+/, "");
  return canonical.origin + path + url.search;
}
