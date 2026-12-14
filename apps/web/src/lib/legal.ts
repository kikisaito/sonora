/**
 * Datos del responsable que aparecen en el Aviso de privacidad y los Términos.
 * Un solo sitio para cambiarlos. Deben revisarse con alguien de leyes antes
 * de abrir Sonora al público (docs/CONFIGURACION.md §6).
 */
export const LEGAL = {
  /** Versión vigente: debe coincidir con PRIVACY_DOCS_VERSION de la API (módulo privacy). */
  version: "2026-12-14",
  updated: "14 de diciembre de 2026",
  responsible: "el equipo desarrollador de Sonora, proyecto académico de la carrera de Ingeniería en Tecnologías de la Información e Innovación Digital",
  /** Domicilio de contacto. Pendiente de confirmar por el responsable (dirección completa). */
  address: "Universidad Politécnica de Chiapas, Suchiapa, Chiapas, México",
  privacyEmail: "privacidad@kikisait0.me",
  supportEmail: "soporte@kikisait0.me",
  /** Plazo de respuesta a solicitudes ARCO (LFPDPPP). */
  arcoDays: 20,
  minAge: 18,
  jurisdiction: "Tuxtla Gutiérrez, Chiapas, México",
} as const;
