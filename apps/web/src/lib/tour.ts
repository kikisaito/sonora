/**
 * Estado del recorrido guiado (tutorial de las secciones). Es lo único que va
 * en el paquete principal: el recorrido en sí (`components/app/tour.tsx`) se
 * descarga solo cuando hay que mostrarlo.
 *
 * - Al terminar el registro (onboarding) se marca como «pendiente» y se abre
 *   solo en el inicio. Las cuentas que ya existían no lo ven de golpe.
 * - Al cerrarlo (terminado o saltado) queda «visto» en este dispositivo.
 * - «Ver el tutorial» en el menú de la cuenta lo abre cuando sea.
 */
const key = (userId: string) => `sonora:tutorial:${userId}`;
export const TOUR_EVENT = "sonora:tutorial";

function write(userId: string, value: "pendiente" | "visto") {
  try {
    window.localStorage.setItem(key(userId), value);
  } catch {
    // sin almacenamiento (modo privado estricto): no se recuerda, sin más
  }
}

export function markTourPending(userId: string) {
  write(userId, "pendiente");
}

export function markTourSeen(userId: string) {
  write(userId, "visto");
}

export function isTourPending(userId: string): boolean {
  try {
    return window.localStorage.getItem(key(userId)) === "pendiente";
  } catch {
    return false;
  }
}

/** Abre el recorrido desde cualquier parte (menú de la cuenta, ajustes…). */
export function startTour() {
  window.dispatchEvent(new Event(TOUR_EVENT));
}
