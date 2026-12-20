/**
 * @sonora/contracts — contrato HTTP entre la API y la web.
 *
 * Reglas (docs/ARQUITECTURA.md):
 * - Solo TIPOS. Nada de código, nada de dependencias: la web no puede
 *   arrastrar nada del servidor a través de este paquete.
 * - Describe lo que VIAJA en el JSON: las fechas son texto ISO 8601.
 * - La API comprueba en compilación que lo que devuelve encaja con estos
 *   tipos (apps/api/src/server/http/contract.ts). Si cambias un tipo aquí,
 *   el typecheck de la API te dirá qué módulo no lo cumple.
 */

/** Fecha en ISO 8601, p. ej. "2026-12-13T15:51:19.000Z". */
export type IsoDate = string;

// ───────────────────────── Comunes ─────────────────────────

/** Página de resultados con cursor (nunca OFFSET). */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Cuerpo de cualquier error de la API. */
export interface ApiErrorBody {
  /** NOT_FOUND, FORBIDDEN, VALIDATION, RATE_LIMITED, UNAVAILABLE, INTERNAL… */
  error: string;
  /** Mensaje en español, listo para mostrar. */
  message: string;
  /** Solo en errores internos: para buscar el detalle en los logs. */
  errorId?: string;
}

export type Role = "user" | "admin" | "dev";
/** "private": solo quien la publicó («Solo yo»). */
export type Visibility = "public" | "followers" | "group" | "custom" | "private";
export type ProviderName = "deezer" | "itunes";
export type PlayerMode = "preview" | "embed";

export interface Genre {
  id: number;
  name: string;
  slug: string;
}

// ───────────────────────── Personas ─────────────────────────

export interface UserCard {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  isPrivate: boolean;
}

export interface Profile extends UserCard {
  bio: string | null;
  isMe: boolean;
  /** false = solo ficha básica (perfil privado que no sigo). */
  canViewFull: boolean;
  location: string | null;
  bannerUrl: string | null;
  accentColor: string | null;
  /** Tipografía del nombre grande del perfil. */
  nameFont: FontId;
  favoriteGenres: Genre[];
  anthem: SongInfo | null;
  stats: { followers: number; following: number; posts: number };
  /** Relación con quien mira (null si es su propio perfil). */
  relation: { following: "none" | "pending" | "accepted"; followsYou: boolean } | null;
  /** Insignias (en un perfil privado que no sigo, solo las de rol y las otorgadas). */
  badges: Badge[];
}

// ───────────────────────── Insignias ─────────────────────────

/** role: Dev o Moderación. granted: las da la cuenta dueña. earned: se ganan usando Sonora (se guardan). */
export type BadgeKind = "role" | "granted" | "earned";
export type GrantedBadge = "socio" | "fundador" | "artista" | "colaborador";

export interface Badge {
  id: string;
  kind: BadgeKind;
  label: string;
  description: string;
  /** Chapa del catálogo con que se muestra: /chapas/<art>.webp */
  art: string;
}

/** Una insignia con mi progreso: las que tengo y lo que me falta. */
export interface BadgeProgress extends Badge {
  earned: boolean;
  hint: string | null;
  earnedAt: IsoDate | null;
}

/** Una chapa del catálogo fijo (no se pueden subir). */
export interface ChapaView {
  id: string;
  label: string;
}

/** GET /api/me/badges */
export interface MyBadges {
  badges: BadgeProgress[];
  catalog: ChapaView[];
  /** Conseguidas y sin ver: la web muestra «¡Nueva insignia!». POST /api/me/badges/seen las marca. */
  unseen: Badge[];
}

/** GET/POST /api/staff/badges */
export interface GrantedBadges {
  username: string;
  badges: GrantedBadge[];
}

// ───────────────────────── Métricas (solo la cuenta dueña) ─────────────────────────

export interface DayCount {
  day: string;
  count: number;
}

/** GET /api/staff/metrics: conteos y datos públicos; nada privado. */
export interface StaffMetrics {
  totals: {
    users: number;
    onboarded: number;
    newLast7Days: number;
    newLast30Days: number;
    activeLast7Days: number;
    posts: number;
    comments: number;
    likes: number;
    plays: number;
    follows: number;
  };
  signupsByDay: DayCount[];
  postsByDay: DayCount[];
  topSongs: { id: string; title: string; artists: string; coverUrl: string | null; posts: number }[];
  generatedAt: IsoDate;
}

/** GET /api/staff/members: quién se ha unido (nombre, @usuario y fecha). */
export interface NewMember {
  user: UserCard;
  joinedAt: IsoDate;
  onboarded: boolean;
  posts: number;
}

/** GET /api/me */
export interface MyAccount {
  id: string;
  email: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  isPrivate: boolean;
  role: Role;
  onboarded: boolean;
  mustAcceptTerms: boolean;
  mfaEnabled: boolean;
  /** false = la cuenta entra solo con Google (no tiene contraseña de Sonora). */
  hasPassword: boolean;
  accentColor: string | null;
  /** Staff sin MFA: hay que pedirle que lo active antes de moderar. */
  mustEnableMfa: boolean;
  nextUsernameChangeAt: IsoDate | null;
  /** El recorrido guiado no se ha visto: la web lo abre sola en el inicio. */
  tourPending: boolean;
}

export interface Suggestion {
  user: UserCard;
  mutualCount: number;
  sharedGenres: { id: number; name: string }[];
}

export interface AudienceGroup {
  id: string;
  name: string;
  isCloseFriends: boolean;
  memberCount: number;
}

export interface FollowRequest {
  id: string;
  user: UserCard;
  createdAt: IsoDate;
}

// ───────────────────────── Música ─────────────────────────

export interface SongInfo {
  id: string;
  title: string;
  albumTitle: string | null;
  coverUrl: string | null;
  durationMs: number | null;
  publicPostCount: number;
  artists: { id: string; name: string; isMain: boolean }[];
  genres: Genre[];
}

export interface ArtistInfo {
  id: string;
  name: string;
  imageUrl: string | null;
  publicPostCount: number;
}

/** Resultado de buscar una canción para publicar. */
export interface TrackSearchResult {
  provider: ProviderName;
  providerTrackId: string;
  title: string;
  artistNames: string[];
  albumTitle: string | null;
  coverUrl: string | null;
  durationMs: number | null;
  /** null en modo "embed": las previews solo suenan en el reproductor oficial. */
  previewUrl: string | null;
  /** Reproductor oficial del proveedor (siempre que se pueda construir). */
  embedUrl: string | null;
}

/** GET /api/catalog/discover: éxitos del proveedor que rellenan Explorar. */
export interface DiscoverTrack extends TrackSearchResult {
  providerUrl: string | null;
}

/** GET /api/catalog/discover/:trackId/preview: vista previa de un éxito, al pulsar «Escuchar» (null en modo embed o si ya no hay). */
export interface DiscoverPreview {
  previewUrl: string | null;
}

/** GET /api/posts/:id/play */
export interface Playable {
  url: string;
  provider: ProviderName;
  providerUrl: string | null;
  trackId: string;
}

// ───────────────────────── Publicaciones ─────────────────────────

export type PostCardTheme = "glass" | "light" | "dark" | "color";
export type PostCardLayout = "stack" | "overlay" | "quote";
export type PostTextStyle = "normal" | "headline" | "quiet";
/** Tipografías del catálogo (las mismas que acepta la API). "sonora" es la de siempre. */
export type FontId = "sonora" | "revista" | "poster" | "clasica" | "manuscrita" | "maquina" | "redonda" | "artistica";

/** Cómo se ve la tarjeta de una publicación (lo elige quien publica). */
export interface PostStyle {
  theme: PostCardTheme;
  /** Obligatorio con theme = "color" (#rrggbb). */
  color: string | null;
  /** stack: foto arriba y texto abajo; overlay: texto sobre la foto; quote: el texto manda y la portada va pequeña. */
  layout: PostCardLayout;
  textStyle: PostTextStyle;
  font: FontId;
  /** Un emoji sobre la foto, o null. */
  sticker: string | null;
  /** Insignia que luce como sticker (al publicar se manda su id; al leer llega con su chapa). */
  badge: { id: string; label: string; art: string } | null;
}

/** Un elemento del carrusel de una publicación. */
export interface PostMediaItem {
  kind: "image" | "video" | "gif";
  url: string;
  width: number | null;
  height: number | null;
}

/** POST /api/posts/media: una foto o vídeo subido para el carrusel (se publica con su id). */
export interface UploadedPostMedia {
  id: string;
  kind: "image" | "video";
  url: string | null;
  width: number | null;
  height: number | null;
}

export interface PostView {
  id: string;
  /** Enlace corto: /p/<shortId>. */
  shortId: string;
  author: UserCard;
  song: {
    id: string;
    title: string;
    albumTitle: string | null;
    coverUrl: string | null;
    artists: { id: string; name: string }[];
    genres: Genre[];
  };
  /** De dónde sale la preview: atribución y enlace a la canción completa. */
  source: { provider: ProviderName; url: string | null; embedUrl: string | null } | null;
  /** Foto del post o, si no hay, la portada de la canción. */
  imageUrl: string | null;
  /** Carrusel (hasta 10, en orden). Vacío en las publicaciones de antes, que usan imageUrl/videoUrl/gif. */
  media: PostMediaItem[];
  /** Vídeo corto que acompaña a la canción (URL firmada), si lo hay. */
  videoUrl: string | null;
  /** GIF de GIPHY que acompaña a la canción, si lo hay. */
  gif: GifRef | null;
  description: string | null;
  style: PostStyle;
  /** Menciones con el @usuario actual. */
  mentions: { start: number; length: number; userId: string; username: string }[];
  hashtags: string[];
  /** Segundo de la vista previa (0–25) en el que empieza a sonar. */
  previewStartSec: number;
  /** Quien publicó marcó dónde empieza la letra: GET /api/posts/:id/lyrics. */
  hasLyrics: boolean;
  lyricsOffsetMs: number | null;
  stats: { likes: number; plays: number; saves: number | null; comments: number; reposts: number };
  /** canRepost: publicación pública de otra persona (se puede compartir en el perfil). */
  viewer: { liked: boolean; saved: boolean; reposted: boolean; canRepost: boolean; isAuthor: boolean };
  /** Solo para el autor. */
  audience: { visibility: Visibility; groupId: string | null; mode: "include" | "exclude" | null } | null;
  createdAt: IsoDate;
  editedAt: IsoDate | null;
}

/** Página de un feed; "Para ti" devuelve además sessionId (ranking fijo al hacer scroll). */
export interface FeedPage extends Page<PostView> {
  sessionId?: string;
}

export type CollectionItem = { postId: string; createdAt: IsoDate } & ({ available: true; post: PostView } | { available: false });

/** GET /api/me/discoveries: canciones que te gustaron en publicaciones de otras personas, una vez cada una. */
export interface Discovery {
  song: { id: string; title: string; albumTitle: string | null; coverUrl: string | null; artists: string[] };
  discoveredAt: IsoDate;
  /** Quién la compartió, si su cuenta sigue activa. */
  from: UserCard | null;
  /** La publicación de origen, si todavía la puedes ver (para escucharla). */
  post: PostView | null;
}

export interface SearchResults {
  songs: { id: string; title: string; coverUrl: string | null; artists: string[]; postCount: number }[];
  artists: { id: string; name: string; imageUrl: string | null; postCount: number }[];
  users: UserCard[];
  hashtags: { tag: string; postCount: number }[];
  posts: PostView[];
}

// ───────────────────────── Space del perfil ─────────────────────────

export type TileKind = "song" | "album" | "artist" | "header" | "note" | "photo" | "video";
export type TileTheme = "cover" | "glass" | "light" | "dark";
export type SpaceMediaKind = "image" | "animated" | "video";

/** Foto, GIF (WebP animado) o vídeo subido para el Space. POST /api/me/space/media */
export interface SpaceMedia {
  id: string;
  kind: SpaceMediaKind;
  /** URL firmada y temporal. */
  url: string | null;
  width: number | null;
  height: number | null;
}

/** Ficha del Space de un perfil. */
export interface SpaceTile {
  id: string;
  kind: TileKind;
  /** Ancho y alto en celdas de una rejilla de 4 columnas (1–4). */
  cols: number;
  rows: number;
  theme: TileTheme;
  /** Color de fondo (#rrggbb) o null. */
  color: string | null;
  /** Tipografía de las fichas de texto (nota y encabezado). */
  font: FontId;
  media: SpaceMedia | null;
  /** GIF de GIPHY de una ficha de foto. */
  gif: GifRef | null;
  song: { id: string; title: string; albumTitle: string | null; coverUrl: string | null; artists: string[] } | null;
  artist: { id: string; name: string; imageUrl: string | null } | null;
  text: string | null;
}

/** Estado corto del perfil; caduca a las 24 h. */
export interface ProfileStatus {
  /** null = solo la canción que suena. */
  text: string | null;
  song: { id: string; title: string; coverUrl: string | null; artists: string[] } | null;
  setAt: IsoDate;
}

/** GET /api/users/:username/space y respuesta de PUT /api/me/space */
export interface ProfileSpace {
  tiles: SpaceTile[];
  status: ProfileStatus | null;
  /** Fondo detrás de la tarjeta del perfil, o null (el negro de siempre). */
  backdrop: ProfileBackdrop | null;
}

/** Fondo del perfil. PUT /api/me/backdrop con BackdropInput. */
export interface ProfileBackdrop {
  kind: "gradient" | "media" | "gif";
  /** Degradado: 2 o 3 colores (#rrggbb) y su ángulo. */
  colors: string[] | null;
  angle: number;
  media: SpaceMedia | null;
  gif: GifRef | null;
  /** Difuminado (px, 0–60) y oscurecido (%, 0–90). */
  blur: number;
  dim: number;
}

export type BackdropInput =
  | { kind: "none" }
  | { kind: "gradient"; colors: string[]; angle?: number }
  | { kind: "media"; mediaId: string; blur?: number; dim?: number }
  | { kind: "gif"; gifId: string; blur?: number; dim?: number };

/** GET /api/users/:username/status-song */
export interface StatusPlayable {
  /** Preview (modo preview) o null. */
  url: string | null;
  /** Iframe del proveedor (modo embed) o null. */
  embedUrl: string | null;
  provider: string;
  providerUrl: string | null;
}

/** Referencia a una pista del proveedor (para fichas nuevas). */
export interface TrackRef {
  provider: ProviderName;
  providerTrackId: string;
}

/** Ficha que envía la web al guardar el Space (PUT /api/me/space). */
export type SpaceTileInput = { cols?: number; rows?: number; theme?: TileTheme; color?: string | null; font?: FontId } & (
  | { kind: "song" | "album"; songId?: string; track?: TrackRef }
  | { kind: "artist"; artistId?: string; track?: TrackRef }
  | { kind: "header" | "note"; text: string }
  | { kind: "photo" | "video"; mediaId: string; text?: string | null }
  | { kind: "photo"; gifId: string; text?: string | null }
);

// ───────────────────────── Moderación ─────────────────────────

export type ReportReason = "spam" | "offensive" | "impersonation" | "copyright" | "underage";

export type ModerationAction =
  | "hide_post" | "unhide_post" | "delete_post" | "suspend_user" | "reactivate_user"
  | "resolve_report" | "dismiss_report" | "change_role" | "merge_songs" | "merge_artists";

export interface ReportItem {
  id: string;
  createdAt: IsoDate;
  reason: ReportReason;
  status: "pending" | "resolved" | "dismissed";
  reporter: UserCard | null;
  /** El post reportado (el staff lo puede ver porque está reportado). */
  post: PostView | null;
  user: UserCard | null;
}

export interface LogEntry {
  id: number;
  createdAt: IsoDate;
  actorUsername: string;
  action: ModerationAction;
  targetUsername: string | null;
  targetPostId: string | null;
  reportId: string | null;
  note: string | null;
}

// ───────────────────────── Configuración pública ─────────────────────────

/** GET /api/config */
export interface PublicConfig {
  playerMode: PlayerMode;
  /** Hay credenciales de Google configuradas: la web muestra «Continuar con Google». */
  googleSignIn: boolean;
  /** Hay clave de GIPHY: la web muestra el buscador de GIF. */
  gifs: boolean;
  /** Letras activadas (LYRICS_ENABLED): si no, la web no ofrece añadirlas ni las muestra. */
  lyrics: boolean;
}

// ───────────────────────── GIF (GIPHY) ─────────────────────────

/** GIF guardado en una publicación, un comentario o una ficha del Space. */
export interface GifRef {
  id: string;
  url: string;
  width: number;
  height: number;
}

/** Resultado del buscador (GET /api/gifs?q=&offset=). */
export interface GifView extends GifRef {
  title: string;
  /** Versión ligera para la cuadrícula. */
  previewUrl: string;
}

export interface GifPage {
  items: GifView[];
  next: number | null;
}

// ───────────────────────── Privacidad (LFPDPPP) ─────────────────────────

export type ConsentPurpose = "terms_privacy" | "age" | "secondary_email" | "personalization";

/** GET y PUT /api/me/privacy */
export interface PrivacySettings {
  /** Finalidad secundaria: recibir novedades por correo (opt-in). */
  secondaryEmail: boolean;
  /** false = me opongo a las recomendaciones personalizadas. */
  personalization: boolean;
  documentVersion: string;
  /** Historial de consentimientos dados y retirados. */
  consents: { purpose: ConsentPurpose; granted: boolean; documentVersion: string; createdAt: IsoDate }[];
}

export type ArcoRight = "access" | "rectification" | "cancellation" | "opposition" | "revocation";
export type ArcoStatus = "pending" | "in_progress" | "resolved" | "rejected";

/** POST y GET /api/me/arco */
export interface ArcoRequest {
  id: string;
  right: ArcoRight;
  details: string;
  status: ArcoStatus;
  response: string | null;
  createdAt: IsoDate;
  /** Plazo legal: 20 días hábiles. */
  dueAt: IsoDate;
  resolvedAt: IsoDate | null;
}

/** GET /api/staff/arco */
export interface StaffArcoRequest extends ArcoRequest {
  user: { id: string; username: string | null; email: string };
  overdue: boolean;
}

// ───────────────────────── Comentarios y notificaciones ─────────────────────────

/** GET/POST /api/posts/:id/comments */
export interface CommentView {
  id: string;
  postId: string;
  body: string;
  /** Comentario al que responde (un solo nivel), o null. */
  parentId: string | null;
  /** GIF de GIPHY del comentario, si lo hay. */
  gif: GifRef | null;
  /** @menciones enlazadas (solo a personas que se siguen mutuamente con quien comenta). */
  mentions: { start: number; length: number; userId: string; username: string }[];
  author: UserCard;
  createdAt: IsoDate;
  canDelete: boolean;
  /** «Me gusta» (nota musical) y si yo lo di. */
  likes: number;
  likedByMe: boolean;
}

export type NotificationKind = "follow" | "follow_request" | "follow_accepted" | "like" | "save" | "comment" | "reply" | "mention" | "comment_mention" | "comment_like" | "repost" | "badge" | "staff_invite";

/** GET /api/me/notifications */
export interface NotificationView {
  id: string;
  kind: NotificationKind;
  /** null en las de Sonora (insignias). */
  actor: UserCard | null;
  /** Insignia ganada u otorgada (kind "badge"). */
  badge: { id: string; label: string; art: string } | null;
  post: { id: string; title: string; coverUrl: string | null } | null;
  comment: string | null;
  createdAt: IsoDate;
  read: boolean;
}

// ───────────────────────── Letras (LRCLIB) ─────────────────────────

/** Una línea de la letra: `t` en milisegundos (en la canción completa o, en un post, en la vista previa). */
export interface LyricLine {
  t: number;
  text: string;
}

/** GET /api/lyrics (letra completa para elegir el inicio) y GET /api/posts/:id/lyrics (solo el fragmento). */
export interface LyricsView {
  lines: LyricLine[];
  source: "LRCLIB";
  sourceUrl: string;
}

// ───────────────────────── Equipo de moderación ─────────────────────────

export type StaffInvitationStatus = "pending" | "accepted" | "declined" | "revoked";

/** GET /api/staff/team (solo la cuenta dueña) */
export interface StaffTeam {
  members: { user: UserCard; role: "admin" | "dev"; mfa: boolean }[];
  invitations: { user: UserCard; status: StaffInvitationStatus; createdAt: IsoDate; respondedAt: IsoDate | null }[];
}

