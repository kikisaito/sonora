"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { XIcon } from "lucide-react";
import { cover } from "@/lib/cover";

/**
 * Marco de las fichas que se abren sobre Explorar (una publicación o un éxito
 * del proveedor). Va en un portal al final de <body>: dentro de Explorar
 * quedaba por debajo de la barra de navegación del móvil, que tapaba los
 * botones de abajo (entre ellos «Escuchar»).
 *
 * En el móvil la imagen y el texto se desplazan y la barra de acciones se
 * queda siempre fija abajo; en pantallas grandes, imagen a la izquierda y
 * texto y acciones a la derecha. El botón de cerrar flota y siempre se ve.
 */
export function SheetFrame({
  label,
  backdrop,
  media,
  actions,
  onClose,
  children,
}: {
  label: string;
  /** Imagen que, desenfocada, hace de fondo. */
  backdrop: string | null;
  media: ReactNode;
  actions: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={label} className="fixed inset-0 z-[55] grid place-items-center p-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-6">
      {/* Fondo: la portada desenfocada, oscurecida */}
      <button type="button" tabIndex={-1} aria-hidden onClick={onClose} className="absolute inset-0 cursor-default bg-black/75">
        {backdrop && <img src={cover(backdrop, 250)} alt="" className="h-full w-full scale-125 object-cover opacity-55 blur-3xl" />}
      </button>

      <div className="step-in relative flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-[28px] glass-strong md:grid md:max-h-[86vh] md:grid-cols-[1.1fr_1fr] md:grid-rows-[minmax(0,1fr)_auto]">
        <button
          ref={close}
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute right-3 top-3 z-20 grid size-10 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/15 backdrop-blur hover:bg-black/75"
        >
          <XIcon className="size-4" />
        </button>

        {/* En el móvil, imagen y texto se desplazan juntos; en grande, cada uno en su columna */}
        <div data-sheet-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:contents">
          <div className="relative bg-black/30 md:row-span-2 md:min-h-0 md:overflow-hidden">{media}</div>
          <div className="flex flex-col gap-5 p-5 md:min-h-0 md:overflow-y-auto md:p-6 md:pr-16">{children}</div>
        </div>

        <div data-sheet-actions className="flex shrink-0 items-center gap-2 border-t border-white/10 bg-black/30 px-3 py-3 md:col-start-2 md:border-0 md:bg-transparent md:px-6 md:pb-6 md:pt-2">
          {actions}
        </div>
      </div>
    </div>,
    document.body,
  );
}
