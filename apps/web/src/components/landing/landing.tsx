"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowDownIcon, KeyRoundIcon, LockIcon, ShieldCheckIcon } from "lucide-react";
import { Logo } from "@/components/brand/logo";

/**
 * Presentación de Sonora para visitantes. Vídeo propio de fondo (vinilo,
 * surcos y ondas, generado para Sonora), revelado suave al bajar y una cinta
 * de géneros. Todo respeta «reducir movimiento»: el vídeo se queda en su
 * póster y nada se desliza.
 */
export function Landing() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Revelar al entrar en pantalla
    const items = el.querySelectorAll<HTMLElement>("[data-reveal]");
    if (reduced) {
      items.forEach((i) => i.classList.add("is-in"));
    } else {
      const io = new IntersectionObserver(
        (entries) =>
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("is-in");
              io.unobserve(e.target);
            }
          }),
        { rootMargin: "0px 0px -10% 0px", threshold: 0.15 },
      );
      items.forEach((i) => io.observe(i));
      return () => io.disconnect();
    }
  }, []);

  return (
    <div ref={root} className="landing relative overflow-x-clip bg-[#050505] text-white">
      <Hero />
      <Statement />
      <Features />
      <GenreRibbon />
      <Trust />
      <FinalCta />
      <Footer />
    </div>
  );
}

/** ¿Conviene ahorrar datos? (ahorro de datos activado o conexión 2G/3G lenta). */
function saveData(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return Boolean(c?.saveData) || /(^|-)2g$|^3g$/.test(c?.effectiveType ?? "");
}

/**
 * Vídeo de fondo: se pausa fuera de pantalla y con «reducir movimiento». No se
 * descarga hasta que la página está pintada (el póster cubre mientras tanto),
 * en el móvil usa una versión ligera (540p, ~1,2 MB en vez de 2,6 MB) y con
 * ahorro de datos o conexión lenta se queda en el póster.
 */
function BackgroundVideo({ className = "", lazy = false }: { className?: string; lazy?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    let armed = false;
    const sync = () => {
      if (!armed || mq.matches || !visible) v.pause();
      else void v.play().catch(() => undefined);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        visible = Boolean(e?.isIntersecting);
        sync();
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(v);
    mq.addEventListener("change", sync);
    // Empieza a bajar cuando el navegador está libre (después de pintar)
    const arm = () => {
      if (saveData()) return;
      armed = true;
      v.preload = "auto";
      sync();
    };
    const ric = typeof window.requestIdleCallback === "function";
    const idle = ric ? window.requestIdleCallback(arm, { timeout: lazy ? 4000 : 2000 }) : setTimeout(arm, lazy ? 2500 : 1200);
    return () => {
      io.disconnect();
      mq.removeEventListener("change", sync);
      if (ric) window.cancelIdleCallback(idle as number);
      else clearTimeout(idle);
    };
  }, [lazy]);
  return (
    <video
      ref={ref}
      muted
      loop
      playsInline
      preload="none"
      poster="/landing/poster.webp"
      aria-hidden
      tabIndex={-1}
      className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-[72%_center] sm:object-center ${className}`}
    >
      <source src="/landing/sonora-movil.webm" type="video/webm" media="(max-width: 767px)" />
      <source src="/landing/sonora-movil.mp4" type="video/mp4" media="(max-width: 767px)" />
      <source src="/landing/sonora.webm" type="video/webm" />
      <source src="/landing/sonora.mp4" type="video/mp4" />
    </video>
  );
}

function Cta({ big = false }: { big?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link href="/register" className={`inline-flex items-center rounded-full bg-white font-semibold text-black ${big ? "h-14 px-8 text-lg" : "h-12 px-6"}`}>
        Crear cuenta gratis
      </Link>
      <Link href="/login" className={`inline-flex items-center rounded-full bg-white/10 font-semibold text-white ring-1 ring-white/20 hover:bg-white/15 ${big ? "h-14 px-8 text-lg" : "h-12 px-6"}`}>
        Ya tengo cuenta
      </Link>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative isolate flex min-h-[100svh] flex-col">
      <BackgroundVideo />
      {/* Velos para que el texto se lea sobre el vídeo */}
      <div aria-hidden className="absolute inset-0 -z-0 bg-black/65 sm:bg-transparent sm:bg-gradient-to-r sm:from-black/90 sm:via-black/60 sm:to-black/5" />
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-b from-transparent to-[#050505]" />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" aria-label="Sonora">
          <Logo />
        </Link>
        <nav className="flex items-center gap-2" aria-label="Cuenta">
          <Link href="/login" className="inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold text-white/85 hover:bg-white/10 hover:text-white">
            Entrar
          </Link>
          <Link href="/register" className="inline-flex h-10 items-center rounded-full bg-white px-4 text-sm font-semibold text-black">
            Crear cuenta
          </Link>
        </nav>
      </header>

      <div className="hero-copy relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 pb-24 sm:px-8">
        <p data-reveal className="reveal mb-6 inline-flex w-fit items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm text-white/85 ring-1 ring-white/15">
          <span aria-hidden className="size-2 rounded-full bg-white" /> Una red social para descubrir música
        </p>
        <h1 data-reveal className="reveal font-landing text-[clamp(4.5rem,13vw,11.5rem)] leading-[0.86] tracking-tight [transition-delay:80ms]">
          Escuchar es
          <br />
          mirar con <span className="text-transparent [-webkit-text-stroke:1.5px_white]">cuidado</span>.
        </h1>
        <p data-reveal className="reveal mt-7 max-w-xl text-lg leading-relaxed text-white/80 [text-shadow:0_2px_18px_rgb(0_0_0/0.9)] sm:text-xl [transition-delay:160ms]">
          Comparte una canción con una foto y lo que sabes de ella. Descubre lo que escucha la gente que sigues, y lo que todavía no sabías que te iba a gustar.
        </p>
        <div data-reveal className="reveal mt-9 [transition-delay:240ms]">
          <Cta />
        </div>
      </div>

      <a href="#como-es" className="relative z-10 mx-auto mb-8 inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm text-white/65 hover:text-white">
        <ArrowDownIcon className="size-4 animate-bounce" aria-hidden /> Descubre cómo es
      </a>
    </section>
  );
}

function Statement() {
  return (
    <section id="como-es" className="mx-auto max-w-5xl scroll-mt-10 px-5 py-28 text-center sm:px-8">
      <p data-reveal className="reveal font-landing text-[clamp(2.6rem,6.5vw,5rem)] leading-[0.95] tracking-tight">
        Cada publicación es una canción, una imagen y una historia. <span className="text-white/45">Nada de algoritmos que gritan: gente que comparte lo que de verdad escucha.</span>
      </p>
    </section>
  );
}

const FEATURES = [
  {
    title: "Una canción, una foto y lo que sabes de ella",
    text: "Elige el segundo exacto en el que empieza a sonar, añade una foto, un vídeo corto o un GIF, y cuenta por qué te importa.",
    visual: "post",
  },
  {
    title: "Explora un lienzo sin fin",
    text: "Arrastra un mar de portadas y activa el modo sonido: suena lo que queda en el centro. Así se encuentra música sin buscarla.",
    visual: "canvas",
  },
  {
    title: "La letra, al ritmo",
    text: "Si quien publica la añade, la letra del fragmento avanza con la música. La pliegas cuando solo quieres escuchar.",
    visual: "lyrics",
  },
  {
    title: "Tu Space, a tu manera",
    text: "Un mosaico en tu perfil con tus canciones, discos, artistas, fotos y notas. Lo acomodas arrastrando y cada ficha brilla con su color.",
    visual: "space",
  },
] as const;

function Features() {
  return (
    <section aria-label="Qué puedes hacer" className="mx-auto max-w-6xl space-y-24 px-5 pb-28 sm:px-8 sm:space-y-32">
      {FEATURES.map((f, i) => (
        <article key={f.title} className={`grid items-center gap-10 md:grid-cols-2 md:gap-16 ${i % 2 ? "md:[&>*:first-child]:order-2" : ""}`}>
          <div data-reveal className="reveal">
            <span className="font-landing text-7xl text-white/15">{String(i + 1).padStart(2, "0")}</span>
            <h2 className="mt-2 font-landing text-[clamp(2.6rem,5vw,4rem)] leading-[0.95] tracking-tight">{f.title}</h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-white/70">{f.text}</p>
          </div>
          <div data-reveal className="reveal [transition-delay:120ms]">
            <Visual kind={f.visual} />
          </div>
        </article>
      ))}
    </section>
  );
}

/** Ilustraciones: las de publicar y letra hechas con CSS; Explorar y Space con capturas reales de la app. */
function Visual({ kind }: { kind: (typeof FEATURES)[number]["visual"] }) {
  if (kind === "post") {
    return (
      <div className="mx-auto max-w-sm rotate-[-2deg] overflow-hidden rounded-[28px] bg-[#111] ring-1 ring-white/10 shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)]">
        <div className="landing-aurora relative aspect-square">
          <span className="absolute bottom-4 right-4 grid size-14 place-items-center rounded-full bg-white text-black shadow-lg">
            <svg viewBox="0 0 24 24" className="ml-0.5 size-6 fill-current" aria-hidden>
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </div>
        <div className="space-y-3 p-5">
          <div className="h-4 w-2/3 rounded-full bg-white/85" />
          <div className="h-3 w-1/3 rounded-full bg-white/35" />
          <div className="mt-4 border-l-2 border-white pl-3">
            <div className="h-3 w-5/6 rounded-full bg-white/60" />
            <div className="mt-2 h-3 w-1/2 rounded-full bg-white/60" />
          </div>
          <div className="flex gap-2 pt-2">
            <span className="h-7 w-16 rounded-full ring-1 ring-white/20" />
            <span className="h-7 w-20 rounded-full ring-1 ring-white/20" />
          </div>
        </div>
      </div>
    );
  }
  if (kind === "canvas") {
    // Captura real del lienzo de Explorar (portadas de las vistas previas de Deezer)
    return (
      <div className="relative aspect-[1400/880] overflow-hidden rounded-[28px] ring-1 ring-white/10 shadow-[0_40px_90px_-30px_rgb(0_0_0/0.9)]">
        <img
          src="/landing/explorar.webp"
          alt="El lienzo de Explorar de Sonora: un mosaico de portadas que se arrastra en cualquier dirección"
          width={1400}
          height={880}
          loading="lazy"
          decoding="async"
          className="landing-pan h-full w-full object-cover"
        />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_55%,rgb(5_5_5/0.85)_100%)]" />
      </div>
    );
  }
  if (kind === "lyrics") {
    return (
      <div className="glass mx-auto max-w-md rounded-[28px] p-7">
        <div className="mb-5 flex items-center gap-3">
          <span className="landing-aurora size-14 rounded-2xl" />
          <div className="space-y-2">
            <div className="h-3.5 w-32 rounded-full bg-white/85" />
            <div className="h-3 w-20 rounded-full bg-white/35" />
          </div>
        </div>
        <ol className="landing-lyrics space-y-2 font-display text-2xl leading-snug" aria-label="Ejemplo de letra al ritmo">
          <li>Escucho lo que compartes</li>
          <li>y el mundo suena distinto</li>
          <li>cada canción una puerta</li>
          <li>cada foto un recuerdo</li>
        </ol>
        <div className="mt-6 h-1 overflow-hidden rounded-full bg-white/15">
          <span className="landing-progress block h-full bg-white" />
        </div>
      </div>
    );
  }
  // Tu Space al frente y dos Spaces de ejemplo detrás (capturas reales)
  return (
    <div className="relative mx-auto aspect-[5/4] w-full max-w-xl">
      <img
        src="/landing/space-ejemplo-2.webp"
        alt=""
        width={1100}
        height={721}
        loading="lazy"
        decoding="async"
        className="absolute left-0 top-0 w-[68%] -rotate-6 rounded-[22px] opacity-80 ring-1 ring-white/10 shadow-[0_30px_70px_-25px_rgb(0_0_0/0.9)]"
      />
      <img
        src="/landing/space-ejemplo-1.webp"
        alt=""
        width={1100}
        height={721}
        loading="lazy"
        decoding="async"
        className="absolute right-0 top-[6%] w-[68%] rotate-[5deg] rounded-[22px] opacity-90 ring-1 ring-white/10 shadow-[0_30px_70px_-25px_rgb(0_0_0/0.9)]"
      />
      <img
        src="/landing/space-tuyo.webp"
        alt="Un Space de Sonora: fichas de canciones y fotos sobre un fondo de perfil personalizado"
        width={1400}
        height={580}
        loading="lazy"
        decoding="async"
        className="absolute bottom-0 left-1/2 w-[92%] -translate-x-1/2 rounded-[24px] ring-1 ring-white/15 shadow-[0_40px_90px_-25px_rgb(0_0_0/0.95)]"
      />
    </div>
  );
}

const GENRES = ["Pop", "Rock", "Reggaetón", "Jazz", "Indie", "Electrónica", "Regional mexicano", "Lo-fi", "Hip-hop", "K-pop", "Salsa", "Cumbia", "Metal", "R&B", "Clásica", "Punk"];

function GenreRibbon() {
  const row = (reverse: boolean) => {
    const list = reverse ? [...GENRES.slice(8), ...GENRES.slice(0, 8)].reverse() : GENRES;
    return (
    <div className="flex overflow-hidden" aria-hidden>
      <div className={`landing-marquee flex shrink-0 gap-10 pr-10 ${reverse ? "[animation-direction:reverse] [animation-duration:52s]" : ""}`}>
        {[...list, ...list].map((g, i) => (
          <span key={i} className={`whitespace-nowrap font-landing text-[clamp(3rem,8.5vw,6.5rem)] leading-none ${i % 2 ? "text-white/20" : "text-white"}`}>
            {g}
          </span>
        ))}
      </div>
    </div>
    );
  };
  return (
    <section aria-label="Todos los géneros" className="space-y-4 border-y border-white/10 py-14">
      {row(false)}
      {row(true)}
      <p className="sr-only">Todos los géneros: {GENRES.join(", ")}.</p>
    </section>
  );
}

const TRUST = [
  { Icon: LockIcon, title: "Tu privacidad, en serio", text: "Perfil privado, visibilidad por publicación y menciones solo entre quienes se siguen. Las reglas viven en la base de datos." },
  { Icon: KeyRoundIcon, title: "Tu cuenta, protegida", text: "Verificación en dos pasos, passkeys y bloqueo ante intentos sospechosos. Entra con tu correo o con Google." },
  { Icon: ShieldCheckIcon, title: "Tus datos son tuyos", text: "Descárgalos cuando quieras y ejerce tus derechos ARCO desde Ajustes, conforme a la LFPDPPP." },
] as const;

function Trust() {
  return (
    <section aria-label="Confianza" className="mx-auto max-w-6xl px-5 py-28 sm:px-8">
      <h2 data-reveal className="reveal max-w-2xl font-landing text-[clamp(2.6rem,6vw,4.75rem)] leading-[0.95] tracking-tight">Hecha para compartir <span className="text-transparent [-webkit-text-stroke:1.5px_white]">sin exponerte</span>.</h2>
      <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
        {TRUST.map(({ Icon, title, text }, i) => (
          <div key={title} data-reveal className="reveal glass rounded-[28px] p-7" style={{ transitionDelay: `${i * 100}ms` }}>
            <Icon className="size-7" aria-hidden />
            <h3 className="mt-5 text-xl font-semibold">{title}</h3>
            <p className="mt-2 leading-relaxed text-white/65">{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="relative isolate overflow-hidden py-36">
      <BackgroundVideo className="opacity-60" lazy />
      <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-[#050505] via-black/50 to-[#050505]" />
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_55%_at_50%_50%,rgb(0_0_0/0.8),transparent_75%)]" />
      <div className="relative z-10 mx-auto max-w-4xl px-5 text-center sm:px-8">
        <h2 data-reveal className="reveal font-landing text-[clamp(3.4rem,9vw,8rem)] leading-[0.9] tracking-tight">¿Qué estás <span className="text-transparent [-webkit-text-stroke:1.5px_white]">escuchando</span>?</h2>
        <p data-reveal className="reveal mx-auto mt-6 max-w-lg text-lg text-white/75 [transition-delay:100ms]">Compártelo. Alguien está buscando justo esa canción.</p>
        <div data-reveal className="reveal mt-10 flex justify-center [transition-delay:200ms]">
          <Cta big />
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-5 py-10 text-sm text-white/55 sm:px-8">
      <Logo />
      <nav className="flex flex-wrap gap-5" aria-label="Legal">
        <Link href="/terminos" className="hover:text-white">
          Términos de uso
        </Link>
        <Link href="/privacidad" className="hover:text-white">
          Aviso de privacidad
        </Link>
      </nav>
      <p>
        Vistas previas de Deezer y Apple Music. GIF de GIPHY. Letras de LRCLIB. {new Date().getFullYear()} Sonora.
      </p>
    </footer>
  );
}
