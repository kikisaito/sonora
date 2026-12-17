"use client";

import { useEffect, useState, type ComponentType } from "react";
import { toast } from "sonner";

type Closable = { onOpenChange?: (open: boolean) => void; onClose?: () => void; onCancel?: () => void };

/**
 * Carga bajo demanda RESISTENTE A FALLOS DE RED para diálogos y editores que se
 * abren pocas veces. Con `next/dynamic`, si la descarga del fragmento fallaba
 * (sin conexión), el error tumbaba toda la página y el diálogo ya no se podía
 * volver a abrir (estrés del front v3.8). Aquí, si falla, se avisa, se cierra
 * y la próxima vez se vuelve a intentar; lo descargado se guarda para siempre.
 */
export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let cached: ComponentType<P> | null = null;
  function LazyPart(props: P) {
    const [Loaded, setLoaded] = useState<ComponentType<P> | null>(() => cached);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      if (Loaded) return;
      let alive = true;
      load()
        .then((c) => {
          cached = c;
          if (alive) setLoaded(() => c);
        })
        .catch(() => alive && setFailed(true));
      return () => {
        alive = false;
      };
    }, [Loaded]);
    useEffect(() => {
      if (!failed) return;
      toast.error("No se pudo abrir: revisa tu conexión e inténtalo de nuevo");
      const p = props as Closable;
      if (p.onOpenChange) p.onOpenChange(false);
      else if (p.onClose) p.onClose();
      else p.onCancel?.();
    }, [failed]); // eslint-disable-line react-hooks/exhaustive-deps -- se cierra una vez, al fallar
    return Loaded ? <Loaded {...props} /> : null;
  }
  return LazyPart;
}
