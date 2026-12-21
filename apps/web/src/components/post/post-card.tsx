"use client";

import { play as playSound } from "@/lib/sounds";
import { fadeImg } from "@/lib/fade-img";
import Link from "next/link";
import { lazyPart } from "@/lib/lazy-part";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkIcon, HeartIcon, Repeat2Icon, MessageCircleIcon, MoreHorizontalIcon, PauseIcon, PlayIcon, Trash2Icon, FlagIcon, PencilIcon, Loader2Icon, LockIcon } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { PostView } from "@/lib/types";
import { usePlayer } from "@/stores/player";
import { usePlayerMode } from "@/lib/hooks";
import { EmbedPlayer } from "./embed-player";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/app/user-avatar";
import { fullDate, postTime } from "@/lib/time";
import { PostText } from "./post-text";
import { PostMedia } from "./post-media";
import { cardLook, DEFAULT_STYLE, TEXT_CLASS } from "./post-look";
import { fontClass } from "@/lib/fonts";
import { Chapa } from "@/components/app/badges";
import { cover } from "@/lib/cover";

// Se abren pocas veces: se descargan al abrirlos (el de edición trae el selector
// de estilo, de letra, de visibilidad y de la letra de la canción)
const ReportDialog = lazyPart(() => import("./report-dialog").then((m) => m.ReportDialog));
const EditPostDialog = lazyPart(() => import("./edit-post-dialog").then((m) => m.EditPostDialog));

/**
 * Tarjeta de publicación del muro (masonry), con el estilo que eligió quien
 * publica. Con `preview` es solo una vista previa: no se puede interactuar.
 */
type Kind = "like" | "save" | "repost";

export function PostCard({
  post: initial,
  queue,
  embedOpenByDefault,
  preview,
  priority,
  appear,
}: {
  post: PostView;
  queue?: PostView[];
  embedOpenByDefault?: boolean;
  preview?: boolean;
  /** Primera tarjeta visible: su imagen es la principal de la pantalla. */
  priority?: boolean;
  /** Entrada escalonada en el muro: retraso en ms (sin valor, no se anima). */
  appear?: number;
}) {
  const [own, setPost] = useState(initial);
  // En la vista previa manda lo que llega por props (cambia al elegir estilos)
  const post = preview ? initial : own;
  const [reporting, setReporting] = useState(false);
  // Latido del corazón: solo al dar «me gusta» con el dedo, no al cargar
  const [pops, setPops] = useState(0);
  const [editing, setEditing] = useState(false);
  const qc = useQueryClient();
  // Cada tarjeta escucha solo lo suyo del reproductor: al pulsar reproducir ya
  // no se vuelve a pintar el muro entero (INP de 464 ms con 100 tarjetas)
  const isCurrent = usePlayer((s) => s.current?.id === post.id);
  const playing = usePlayer((s) => s.current?.id === post.id && s.playing);
  const loading = usePlayer((s) => s.current?.id === post.id && s.loading);
  const play = usePlayer((s) => s.play);
  const mode = usePlayerMode();
  // Modo embed: el iframe solo se crea al pulsar (un muro con decenas de
  // iframes sería lentísimo y avisaría al proveedor de cada visita)
  const [embedOpen, setEmbedOpen] = useState(embedOpenByDefault ?? false);
  const embedUrl = mode === "embed" ? (post.source?.embedUrl ?? null) : null;

  /**
   * Me gusta, guardar y repost: la pantalla cambia al instante, pero al servidor va una
   * sola petición a la vez y al final se envía la ÚLTIMA intención. Antes cada
   * toque lanzaba su petición: con toques rápidos llegaban desordenadas y la
   * pantalla acababa distinta del servidor (estrés del front v3.6).
   */
  const sync = useRef({
    like: { desired: initial.viewer.liked, confirmed: initial.viewer.liked, busy: false },
    save: { desired: initial.viewer.saved, confirmed: initial.viewer.saved, busy: false },
    repost: { desired: initial.viewer.reposted, confirmed: initial.viewer.reposted, busy: false },
  });
  const FLAG = { like: "liked", save: "saved", repost: "reposted" } as const;
  const show = (kind: Kind, on: boolean) =>
    setPost((p) => {
      if (p.viewer[FLAG[kind]] === on) return p;
      const d = on ? 1 : -1;
      return {
        ...p,
        viewer: { ...p.viewer, [FLAG[kind]]: on },
        stats:
          kind === "like"
            ? { ...p.stats, likes: Math.max(0, p.stats.likes + d) }
            : kind === "repost"
              ? { ...p.stats, reposts: Math.max(0, p.stats.reposts + d) }
              : p.stats,
      };
    });

  async function toggle(kind: Kind) {
    const st = sync.current[kind];
    st.desired = !st.desired;
    show(kind, st.desired);
    playSound(st.desired ? kind : "undo");
    if (st.busy) return; // la petición en curso enviará después la última intención
    st.busy = true;
    try {
      while (st.confirmed !== st.desired) {
        const want = st.desired;
        await api(`/api/posts/${post.id}/${kind}`, { method: want ? "POST" : "DELETE" });
        st.confirmed = want;
        // La pestaña «Reposts» del perfil se pone al día
        if (kind === "repost") void qc.invalidateQueries({ queryKey: ["user-reposts"] });
      }
    } catch (e) {
      st.desired = st.confirmed;
      show(kind, st.confirmed);
      toast.error(errorMessage(e));
    } finally {
      st.busy = false;
    }
  }

  /**
   * Abre un diálogo DESPUÉS de que el menú termine de cerrarse y devuelva el foco
   * al botón «⋯». Si se abren a la vez, el foco se cruza y a veces el siguiente
   * toque en «⋯» no abría el menú (estrés del front v3.8). Así, al cerrar el
   * diálogo, el foco vuelve ordenado al botón.
   */
  const afterMenu = (open: () => void) => requestAnimationFrame(() => requestAnimationFrame(open));

  async function remove() {
    if (!confirm("¿Enviar esta publicación a la papelera? Podrás restaurarla durante 30 días.")) return;
    try {
      await api(`/api/posts/${post.id}`, { method: "DELETE" });
      toast.success("Publicación enviada a la papelera");
      void qc.invalidateQueries();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  const playingHere = isCurrent && playing;
  const style = post.style ?? DEFAULT_STYLE;
  const look = cardLook(style);
  const quote = style.layout === "quote" && Boolean(post.description);
  // En «Cita», los archivos propios (carrusel, vídeo o GIF) se muestran enteros y
  // la miniatura pasa a ser la portada del álbum
  const quoteMedia = quote && (Boolean(post.media?.length) || Boolean(post.videoUrl) || Boolean(post.gif));
  const quoteThumb = quoteMedia ? post.song.coverUrl : post.imageUrl;
  const overlay = style.layout === "overlay";

  const playButton = (
    <>
      {mode === "preview" && (
        <Button
          size="icon"
          aria-label={playingHere ? "Pausar" : "Reproducir"}
          onClick={() => void play(post, queue)}
          className="absolute bottom-4 right-4 z-10 size-12 rounded-full shadow-[0_8px_24px_-6px_rgb(0_0_0/0.6)]"
        >
          {isCurrent && loading ? <Loader2Icon className="animate-spin" /> : playingHere ? <PauseIcon className="fill-current" /> : <PlayIcon className="ml-0.5 fill-current" />}
        </Button>
      )}
      {embedUrl && !embedOpen && (
        <Button
          size="icon"
          aria-label="Abrir el reproductor"
          onClick={() => setEmbedOpen(true)}
          className="absolute bottom-4 right-4 z-10 size-12 rounded-full shadow-[0_8px_24px_-6px_rgb(0_0_0/0.6)]"
        >
          <PlayIcon className="ml-0.5 fill-current" />
        </Button>
      )}
    </>
  );

  const sticker = style.badge ? (
    <span title={style.badge.label} className="pointer-events-none absolute right-3 top-3 z-10 rotate-[8deg] select-none drop-shadow-[0_6px_10px_rgb(0_0_0/0.45)]">
      <Chapa art={style.badge.art} size={48} className="ring-2 ring-white/80" />
      <span className="sr-only">Insignia {style.badge.label}</span>
    </span>
  ) : (
    style.sticker && (
      <span aria-hidden className="pointer-events-none absolute right-3 top-3 z-10 rotate-[8deg] select-none text-[40px] leading-none drop-shadow-[0_6px_10px_rgb(0_0_0/0.45)]">
        {style.sticker}
      </span>
    )
  );

  const onlyMe = post.audience?.visibility === "private";
  const titleBlock = (onImage: boolean) => (
    <div className="space-y-0.5">
      <Link href={`/song/${post.song.id}`} className="block text-[15px] font-bold leading-snug hover:underline">
        {post.song.title}
      </Link>
      <div className={`text-sm ${onImage ? "text-white/70" : "text-[var(--card-muted)]"}`}>
        {post.song.artists.map((a, i) => (
          <span key={a.id}>
            {i > 0 && ", "}
            <Link href={`/artist/${a.id}`} className="hover:underline">
              {a.name}
            </Link>
          </span>
        ))}
      </div>
      {(!preview || onlyMe) && (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {!preview && (
            <time dateTime={post.createdAt} title={fullDate(post.createdAt)} suppressHydrationWarning className={`block text-xs ${onImage ? "text-white/55" : "text-[var(--card-muted)] opacity-80"}`}>
              {postTime(post.createdAt)}
            </time>
          )}
          {onlyMe && (
            // Solo la ve su autor (el servidor solo manda la audiencia a quien publicó)
            <span title="Publicación privada: solo tú la ves" className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/15 backdrop-blur">
              <LockIcon className="size-3" aria-hidden /> Solo tú
            </span>
          )}
        </div>
      )}
    </div>
  );

  const description = (onImage: boolean) =>
    post.description && (
      <div className={`relative py-1 pl-4 pr-1 ${TEXT_CLASS[style.textStyle]} ${fontClass(style.font)}`}>
        <span aria-hidden className={`absolute bottom-1.5 left-0 top-1.5 w-[3px] rounded-full ${onImage ? "bg-white" : "bg-[var(--card-fg)]"}`} />
        <PostText post={post} />
      </div>
    );

  return (
    <article
      inert={preview || undefined}
      className={`group/card mb-5 break-inside-avoid overflow-hidden rounded-[28px] ring-1 ${preview || embedOpenByDefault ? "" : "card-lift"} ${appear !== undefined ? "card-in" : ""} ${look.className}`}
      style={appear !== undefined ? { ...look.style, animationDelay: `${appear}ms` } : look.style}
    >
      {quote ? (
        // Cita: el texto manda; la portada va pequeña junto al título
        <div className="relative space-y-4 p-5 pb-3">
          {sticker}
          <div className={`pr-10 ${TEXT_CLASS[style.textStyle === "normal" ? "headline" : style.textStyle]} ${fontClass(style.font)}`}>
            <PostText post={post} />
          </div>
          {quoteMedia && (
            // Con carrusel, vídeo o GIF propios, en «Cita» también se ven (antes solo
            // salía la miniatura y el carrusel no aparecía fuera de Explorar)
            <Link href={`/p/${post.shortId}`} aria-label={`Ver ${post.song.title}`} className="block overflow-hidden rounded-2xl ring-1 ring-white/10">
              <PostMedia post={post} priority={priority} imageAlt={`Foto de la publicación de ${post.song.title}`} className="block h-auto w-full bg-muted object-cover" />
            </Link>
          )}
          <div className="flex items-center gap-3">
            <Link href={`/p/${post.shortId}`} aria-label={`Ver ${post.song.title}`} className="relative block size-16 shrink-0 overflow-hidden rounded-xl">
              {quoteThumb ? <img ref={fadeImg} src={cover(quoteThumb, 250)} alt="" className="size-full object-cover" loading="lazy" /> : <div className="aurora size-full" />}
            </Link>
            <div className="min-w-0 flex-1">{titleBlock(false)}</div>
            {mode === "preview" && (
              <Button size="icon" aria-label={playingHere ? "Pausar" : "Reproducir"} onClick={() => void play(post, queue)} className="size-11 shrink-0 rounded-full">
                {isCurrent && loading ? <Loader2Icon className="animate-spin" /> : playingHere ? <PauseIcon className="fill-current" /> : <PlayIcon className="ml-0.5 fill-current" />}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="relative">
          <Link href={`/p/${post.shortId}`} aria-label={`Ver ${post.song.title}`} className="block">
            {post.imageUrl || post.videoUrl || post.gif || post.media?.length ? (
              <PostMedia post={post} priority={priority} imageAlt={`Portada de ${post.song.title}`} className={`block h-auto w-full bg-muted object-cover ${overlay ? "min-h-72" : "min-h-48"}`} />
            ) : (
              <div className={`aurora bg-white/10 ${overlay ? "aspect-[4/5]" : "aspect-square"}`} />
            )}
          </Link>
          {sticker}
          {playingHere && (
            <span className="absolute left-3 top-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white backdrop-blur">
              <span className="size-1.5 animate-pulse rounded-full bg-white" /> Sonando
            </span>
          )}
          {overlay && (
            // Texto encima: degradado para que se lea sobre cualquier foto
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pb-4 pr-20 pt-20 text-white [&_a]:pointer-events-auto">
              <div className="space-y-3">
                {description(true)}
                {titleBlock(true)}
              </div>
            </div>
          )}
          {playButton}
        </div>
      )}
      {embedUrl && embedOpen && <EmbedPlayer url={embedUrl} title={post.song.title} postId={post.id} compact={!embedOpenByDefault} />}

      <div className={`space-y-4 p-4 ${quote ? "pt-1" : ""}`}>
        {!quote && !overlay && (
          <>
            {titleBlock(false)}
            {description(false)}
          </>
        )}

        {post.song.genres.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {post.song.genres.slice(0, 3).map((g) => (
              <Link
                key={g.id}
                href={`/explorar?genero=${g.slug}`}
                className="rounded-full border border-[var(--card-line)] px-2.5 py-0.5 text-[13px] text-[var(--card-muted)] hover:text-[var(--card-fg)]"
              >
                {g.name}
              </Link>
            ))}
          </div>
        )}

        {post.source && (
          <p className="flex flex-wrap gap-x-3 text-xs leading-relaxed text-[var(--card-muted)]">
            <span>
              {mode === "embed"
                ? post.source.provider === "itunes" ? "Reproductor de Apple Music" : "Reproductor de Deezer"
                : post.source.provider === "itunes" ? "Vista previa cortesía de iTunes" : "Vista previa de Deezer"}
            </span>
            {post.source.url && (
              <a href={post.source.url} target="_blank" rel="noopener noreferrer" className="underline decoration-current/30 underline-offset-2 hover:text-[var(--card-fg)]">
                {post.source.provider === "itunes" ? "Completa en Apple Music" : "Completa en Deezer"}
              </a>
            )}
          </p>
        )}

        {/* Dos filas: con las cinco acciones en la misma fila, el nombre se
            quedaba en una letra en tarjetas de ~360 px (las del muro) */}
        <div className="space-y-2 border-t border-[var(--card-line)] pt-3 text-sm text-[var(--card-muted)]">
          <Link href={`/@${post.author.username}`} className="flex w-fit max-w-full items-center gap-2 hover:text-[var(--card-fg)]">
            <UserAvatar name={post.author.displayName} url={post.author.avatarUrl} size={26} />
            <span className="truncate">{post.author.displayName}</span>
          </Link>
          <div className="-mx-1.5 flex items-center gap-1.5">
            <button
              data-sound
              onClick={() => {
                if (!post.viewer.liked) setPops((n) => n + 1);
                void toggle("like");
              }}
              aria-pressed={post.viewer.liked}
              aria-label="Me gusta"
              className={`flex items-center gap-1 rounded-full px-1.5 py-1 text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-ring ${post.viewer.liked ? "text-[var(--card-fg)]" : "hover:text-[var(--card-fg)]"}`}
            >
              <HeartIcon key={pops} className={`size-4 ${pops && post.viewer.liked ? "like-pop" : ""}`} fill={post.viewer.liked ? "currentColor" : "none"} />
              {post.stats.likes}
            </button>
            <Link
              href={`/p/${post.shortId}#comentarios`}
              aria-label={`Comentarios (${post.stats.comments})`}
              className="flex items-center gap-1 rounded-full px-1.5 py-1 text-xs tabular-nums hover:text-[var(--card-fg)] focus-visible:outline-2 focus-visible:outline-ring"
            >
              <MessageCircleIcon className="size-4" />
              {post.stats.comments}
            </Link>
            {(post.viewer.canRepost || post.viewer.reposted) && (
              <button
                data-sound
                onClick={() => void toggle("repost")}
                aria-pressed={post.viewer.reposted}
                aria-label={post.viewer.reposted ? `Quitar de tus reposts (${post.stats.reposts})` : `Compartir en tu perfil (${post.stats.reposts})`}
                title={post.viewer.reposted ? "Quitar de tus reposts" : "Compartir en tu perfil"}
                className={`flex items-center gap-1 rounded-full px-1.5 py-1 text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-ring ${post.viewer.reposted ? "text-[var(--card-fg)]" : "hover:text-[var(--card-fg)]"}`}
              >
                <Repeat2Icon className={`size-4 ${post.viewer.reposted ? "stroke-[2.6]" : ""}`} />
                {post.stats.reposts > 0 && post.stats.reposts}
              </button>
            )}
            <button
              data-sound
              onClick={() => void toggle("save")}
              aria-pressed={post.viewer.saved}
              aria-label="Guardar"
              className={`rounded-full p-1.5 focus-visible:outline-2 focus-visible:outline-ring ${post.viewer.saved ? "text-[var(--card-fg)]" : "hover:text-[var(--card-fg)]"}`}
            >
              <BookmarkIcon className="size-4" fill={post.viewer.saved ? "currentColor" : "none"} />
            </button>
            {/* No modal: uno modal marca toda la página como oculta y bloquea el scroll al abrirse (392 ms con un muro largo) */}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger className="ml-auto rounded-full p-1.5 hover:text-[var(--card-fg)]" aria-label="Más opciones">
                <MoreHorizontalIcon className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {post.viewer.isAuthor ? (
                  <>
                    <DropdownMenuItem onSelect={() => afterMenu(() => setEditing(true))}>
                      <PencilIcon /> Editar
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void remove()} className="text-destructive">
                      <Trash2Icon /> Borrar
                    </DropdownMenuItem>
                  </>
                ) : (
                  <DropdownMenuItem onSelect={() => afterMenu(() => setReporting(true))}>
                    <FlagIcon /> Reportar
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
      {reporting && <ReportDialog open={reporting} onOpenChange={setReporting} target={{ postId: post.id }} />}
      {post.viewer.isAuthor && editing && <EditPostDialog open={editing} onOpenChange={setEditing} post={post} onSaved={setPost} />}
    </article>
  );
}
