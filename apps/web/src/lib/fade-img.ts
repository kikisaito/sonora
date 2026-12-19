/**
 * Fundido de entrada de una imagen (ref de callback): si al montarse aún no ha
 * cargado, se oculta y aparece suave al llegar; si ya estaba en caché, no se
 * toca (nada de parpadeos). Sin JS o si falla, la imagen se ve normal: el
 * atributo solo lo pone el navegador ya hidratado. Estilos en globals.css.
 */
export function fadeImg(img: HTMLImageElement | null) {
  if (!img || img.complete || img.dataset.fade) return;
  img.dataset.fade = "espera";
  const show = () => {
    img.dataset.fade = "lista";
  };
  img.addEventListener("load", show, { once: true });
  img.addEventListener("error", show, { once: true });
}
