/**
 * Datos del responsable que aparecen en el Aviso de privacidad y los Términos.
 * Un solo sitio para cambiarlos (docs/AVISO_DE_PRIVACIDAD.md tiene el texto final).
 */
export const LEGAL = {
  /** Versión vigente: debe coincidir con PRIVACY_DOCS_VERSION de la API (módulo privacy). */
  version: "2026-12-16.1",
  updated: "16 de diciembre de 2026",
  /** Persona física responsable del tratamiento (LFPDPPP, art. sobre identidad del responsable). */
  responsible: "Jaitovich Bisnaud Jiménez",
  /** Domicilio para oír y recibir notificaciones. Completar con calle, número, colonia y C.P. */
  address: "Chiapas, México",
  privacyEmail: "privacidad@kikisait0.me",
  supportEmail: "soporte@kikisait0.me",
  /** Plazos para responder (20 días hábiles) y hacer efectiva (15 días hábiles) una solicitud ARCO. */
  arcoDays: 20,
  arcoEffectiveDays: 15,
  minAge: 18,
  jurisdiction: "Tuxtla Gutiérrez, Chiapas, México",
} as const;
