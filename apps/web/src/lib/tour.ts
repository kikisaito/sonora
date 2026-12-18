/**
 * Abrir el recorrido guiado (tutorial de las secciones) desde cualquier parte.
 * Es lo único que va en el paquete principal: el recorrido en sí
 * (`components/app/tour.tsx`) se descarga solo cuando hay que mostrarlo.
 *
 * Si ya se vio se guarda EN LA CUENTA (`MyAccount.tourPending`, `POST
 * /api/me/tour`): se abre solo una vez tras el registro, en el dispositivo que
 * sea, y «Ver el tutorial» en el menú de la cuenta lo repite cuando se quiera.
 */
export const TOUR_EVENT = "sonora:tutorial";

export function startTour() {
  window.dispatchEvent(new Event(TOUR_EVENT));
}
