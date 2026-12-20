"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BellIcon,
  BookmarkIcon,
  CompassIcon,
  HeadphonesIcon,
  HomeIcon,
  LayoutGridIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  UserIcon,
  type LucideIcon,
} from "lucide-react";

type Step = {
  title: string;
  /** Texto del paso; algunos cambian en el móvil porque la navegación está abajo. */
  text: string | ((mobile: boolean) => string);
  /** Selectores del elemento que se ilumina; se usa el primero visible. Sin ninguno, el paso va centrado. */
  targets?: string[];
  /** Pantalla a la que lleva el paso (p. ej. tu perfil, para enseñar tu Space de verdad). */
  route?: (username: string) => string;
  Icon: LucideIcon;
};

const STEPS: Step[] = [
  {
    title: "Así funciona Sonora",
    text: "Un recorrido rápido por cada sección. Te toma menos de un minuto y puedes saltarlo cuando quieras.",
    Icon: SparklesIcon,
  },
  {
    title: "Inicio",
    text: "Tu muro. En Para ti te recomendamos canciones según lo que escuchas y te gusta; en Siguiendo ves solo lo que comparte la gente que sigues.",
    targets: ['[data-tour="inicio"]'],
    Icon: HomeIcon,
  },
  {
    title: "Explorar",
    text: "Un lienzo infinito con la música pública de todo Sonora. Arrástralo en cualquier dirección y filtra por género para descubrir canciones y gente nueva.",
    targets: ['[data-tour="explorar"]'],
    Icon: CompassIcon,
  },
  {
    title: "Buscar",
    text: "Encuentra canciones, artistas, personas y #hashtags. Desde una canción ves quién más la ha compartido.",
    targets: ['header form[role="search"]', '[data-tour="buscar"]'],
    Icon: SearchIcon,
  },
  {
    title: "Publicar",
    text: "Comparte una canción: búscala, elige el fragmento que va a sonar, añade fotos, GIFs o vídeos y decide quién puede verla (todo el mundo, tus seguidores o solo tú).",
    targets: ['[data-tour="publicar"]'],
    Icon: PlusIcon,
  },
  {
    title: "Avisos",
    text: "Aquí llegan los me gusta, los comentarios, las menciones, los nuevos seguidores y las solicitudes para seguirte si tu cuenta es privada.",
    targets: ['[data-tour="avisos"]'],
    Icon: BellIcon,
  },
  {
    title: "Tu perfil y tu Space",
    text: "Este es tu perfil. En la pestaña Space armas un mosaico a tu gusto con canciones, discos, artistas, fotos, GIFs, vídeos y notas: es lo primero que ve quien te visita. También puedes dejar un estado de 24 horas que se puede escuchar.",
    targets: ['[data-tour="space-tab"]', '[data-tour="perfil"]'],
    route: (u) => `/@${u}?pestana=space`,
    Icon: LayoutGridIcon,
  },
  {
    title: "Tu cuenta",
    text: "Toca tu foto para ir a tu perfil, a tu biblioteca (lo que guardas) y a los ajustes de privacidad y seguridad. Desde ahí también puedes repetir este recorrido.",
    targets: ['[data-tour="cuenta"]'],
    Icon: UserIcon,
  },
  {
    title: "Cómo se escucha",
    text: "Toca reproducir en cualquier publicación para oír su fragmento; el reproductor de abajo sigue sonando mientras navegas. Dale me gusta, guárdala o coméntala, y abre la canción completa en su plataforma.",
    Icon: HeadphonesIcon,
  },
  {
    title: "Listo para empezar",
    text: "En el inicio tienes tus primeros pasos: comparte tu primera canción, sigue a 3 personas y arma tu Space.",
    Icon: BookmarkIcon,
  },
];

type Hole = { x: number; y: number; w: number; h: number; r: number };

/**
 * El hueco iluminado se desliza de un botón al siguiente (340 ms, frenando al
 * llegar) en vez de saltar. Con «reducir movimiento», salta.
 */
function useGlide(target: Hole | null): Hole | null {
  const [shown, setShown] = useState<Hole | null>(null);
  const from = useRef<Hole | null>(null);
  const { x, y, w, h, r } = target ?? { x: NaN, y: NaN, w: NaN, h: NaN, r: NaN };
  useEffect(() => {
    const to = Number.isNaN(x) ? null : { x, y, w, h, r };
    const start = from.current;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const k = !start || !to || reduce ? 1 : Math.min(1, (now - t0) / 340);
      const e = 1 - (1 - k) ** 4;
      const v = to && start && k < 1 ? { x: start.x + (to.x - start.x) * e, y: start.y + (to.y - start.y) * e, w: start.w + (to.w - start.w) * e, h: start.h + (to.h - start.h) * e, r: start.r + (to.r - start.r) * e } : to;
      from.current = v;
      setShown(v);
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [x, y, w, h, r]);
  return shown;
}

const PAD = 8;
const GAP = 14;
const MARGIN = 12;

/** El primer elemento visible (con tamaño) de la lista de selectores. */
function findTarget(selectors: string[] | undefined): HTMLElement | null {
  for (const s of selectors ?? []) {
    for (const el of document.querySelectorAll<HTMLElement>(s)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

/**
 * Recorrido guiado por las secciones: oscurece la pantalla, ilumina el botón de
 * cada sección (en el escritorio la cabecera; en el móvil la barra de abajo) y
 * explica para qué sirve. Teclado: ← → para moverse y Esc para saltarlo. El foco
 * se queda dentro de la tarjeta y vuelve a donde estaba al cerrar.
 *
 * `onClose(true)` = se terminó o se saltó (no se vuelve a abrir solo).
 */
export function Tour({ onClose, username }: { onClose: (seen?: boolean) => void; username?: string | null }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [mobile, setMobile] = useState(false);
  const [vh, setVh] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const step = STEPS[i]!;
  const last = i === STEPS.length - 1;

  const router = useRouter();
  const pathname = usePathname();
  const scrolledFor = useRef(-1);
  // Un paso con pantalla propia (el Space) te lleva a ella; el resto, donde estés
  useEffect(() => {
    if (!step.route || !username) return;
    const to = step.route(username);
    if (pathname !== to.split("?")[0]) router.push(to, { scroll: false });
  }, [step, username, pathname, router]);

  const measure = useCallback(() => {
    setMobile(window.matchMedia("(max-width: 767px)").matches);
    setVh(window.innerHeight);
    const el = findTarget(step.targets);
    // El elemento de otra pantalla aparece al cargar: se lleva a la vista una vez
    if (el && step.route && scrolledFor.current !== i) {
      const r = el.getBoundingClientRect();
      scrolledFor.current = i;
      if (r.top < 80 || r.bottom > window.innerHeight - 120) el.scrollIntoView({ block: "center" });
    }
    setRect(el ? el.getBoundingClientRect() : null);
  }, [step, i]);

  useLayoutEffect(() => {
    // Medir el DOM antes de pintar es justo para lo que sirve useLayoutEffect
    measure(); // eslint-disable-line react-hooks/set-state-in-effect -- posición del elemento iluminado
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    // Lo que se ilumina puede aparecer o moverse después (otra pantalla que carga)
    const poll = window.setInterval(schedule, 250);
    return () => {
      window.clearInterval(poll);
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
    };
  }, [measure]);

  const finish = useCallback(() => onClose(true), [onClose]);
  const next = useCallback(() => (last ? finish() : setI((n) => n + 1)), [last, finish]);
  const prev = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  // El foco entra en la tarjeta y, al cerrar, vuelve a donde estaba
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
  }, [i]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
      } else if (e.key === "ArrowRight") {
        // Con la flecha se avanza pero nunca se cierra: dejarla pulsada no debe
        // saltarse el tutorial (estrés v3.10). Cerrar es el botón o Esc.
        e.preventDefault();
        if (!last) next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prev();
      } else if (e.key === "Tab" && card.current) {
        // Trampa de foco: el Tab no sale de la tarjeta
        const items = [...card.current.querySelectorAll<HTMLElement>("button")];
        if (items.length === 0) return;
        const first = items[0]!;
        const end = items[items.length - 1]!;
        const active = document.activeElement;
        if (!card.current.contains(active)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          end.focus();
        } else if (!e.shiftKey && active === end) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [finish, next, prev, last]);

  const hole = useGlide(rect && { x: rect.left - PAD, y: rect.top - PAD, w: rect.width + PAD * 2, h: rect.height + PAD * 2, r: Math.min(rect.height / 2 + PAD, 28) });
  const text = typeof step.text === "function" ? step.text(mobile) : step.text;

  // Tarjeta: debajo del elemento si está en la mitad de arriba, encima si está abajo
  let place: React.CSSProperties;
  if (!rect) {
    place = { left: "50%", top: "50%", transform: "translate(-50%, -50%)" };
  } else {
    const width = Math.min(360, window.innerWidth - MARGIN * 2);
    const left = Math.min(Math.max(rect.left + rect.width / 2 - width / 2, MARGIN), window.innerWidth - width - MARGIN);
    place = rect.top + rect.height / 2 < vh / 2 ? { left, top: rect.bottom + PAD + GAP } : { left, bottom: vh - rect.top + PAD + GAP };
  }

  return createPortal(
    <div className="fixed inset-0 z-[70]">
      {/* Oscurece la página con un hueco en el elemento (máscara SVG: una sombra
          gigante no se dibuja en pantallas de alta densidad) y bloquea los clics */}
      <svg aria-hidden className="absolute inset-0 size-full">
        {hole && (
          <defs>
            <mask id="tour-hueco">
              <rect width="100%" height="100%" fill="white" />
              <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx={hole.r} fill="black" />
            </mask>
          </defs>
        )}
        <rect width="100%" height="100%" fill="rgb(0 0 0 / 0.75)" mask={hole ? "url(#tour-hueco)" : undefined} />
      </svg>
      {hole && (
        <div
          aria-hidden
          className="pointer-events-none absolute ring-2 ring-white/70"
          style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h, borderRadius: hole.r }}
        />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-titulo"
        aria-describedby="tour-texto"
        className="glass-strong absolute w-[min(360px,calc(100vw-24px))] rounded-[26px] !bg-[#0b0b0b]/95 p-5 shadow-[0_24px_80px_rgb(0_0_0/0.6)]"
        style={place}
      >
        {/* key: cada paso se renueva con un fundido corto (.step-in) */}
        <div key={`c${i}`} className="step-in flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-black">
            <step.Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="cota">
              {i + 1} de {STEPS.length}
            </p>
            <h2 id="tour-titulo" className="font-display text-2xl leading-none">
              {step.title}
            </h2>
          </div>
        </div>
        <p id="tour-texto" aria-live="polite" className="mt-3 text-sm leading-relaxed text-white/75">
          {/* La región que se anuncia se queda; solo se renueva su contenido */}
          <span key={`t${i}`} className="step-in block">{text}</span>
        </p>
        <div className="mt-4 flex gap-1.5" aria-hidden>
          {STEPS.map((_, k) => (
            <span key={k} className={`h-1.5 rounded-full transition-[width,background-color] duration-(--dur-base) ease-(--ease-out) ${k === i ? "w-5 bg-white" : k < i ? "w-1.5 bg-white/60" : "w-1.5 bg-white/20"}`} />
          ))}
        </div>
        <div className="mt-5 flex items-center gap-2">
          {!last && (
            <button type="button" onClick={finish} className="rounded-full px-3 py-2 text-sm font-semibold text-white/65 hover:text-white">
              Saltar
            </button>
          )}
          <div className="ml-auto flex gap-2">
            {i > 0 && (
              <button type="button" onClick={prev} className="h-10 rounded-full bg-white/10 px-4 text-sm font-semibold hover:bg-white/15">
                Atrás
              </button>
            )}
            <button ref={primary} type="button" onClick={next} className="h-10 rounded-full bg-white px-5 text-sm font-semibold text-black">
              {i === 0 ? "Empezar" : last ? "A escuchar" : "Siguiente"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
