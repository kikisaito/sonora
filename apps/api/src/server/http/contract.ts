/**
 * Comprobación EN COMPILACIÓN de que la API cumple el contrato HTTP
 * (@sonora/contracts). No genera código: solo tipos.
 *
 * Jsonify<T> es lo que queda de un tipo del servidor tras JSON.stringify
 * (las fechas pasan a texto). Si un módulo cambia lo que devuelve y deja de
 * encajar con el contrato, `npm run typecheck` falla aquí.
 */
import type { GifPage } from "@/server/modules/gifs";
import type { LyricsView } from "@/server/modules/lyrics";
import type { NewMember, StaffMetrics } from "@/server/modules/metrics";
import type { Badge, BadgeProgress, MyBadges } from "@/server/modules/badges";
import type * as C from "@sonora/contracts";
import type { ArtistInfo, discoverPreview, DiscoverTrack, Playable, SongInfo, TrackSearchResult } from "../modules/catalog";
import type { CollectionItem, Discovery } from "../modules/interactions";
import type { LogEntry, ReportItem, StaffTeam } from "../modules/moderation";
import type { CommentView } from "../modules/comments";
import type { NotificationView } from "../modules/notifications";
import type { PostView } from "../modules/posts";
import type { ArcoRequest, PrivacySettings, StaffArcoRequest } from "../modules/privacy";
import type { Suggestion } from "../modules/reco";
import type { SearchResults } from "../modules/search";
import type { AudienceGroup, FollowRequest } from "../modules/social";
import type { ProfileSpace, SpaceInput, SpaceMedia } from "../modules/space";
import type { getMyAccount, Profile, UserCard } from "../modules/users";

type Jsonify<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Jsonify<U>[]
    : T extends object
      ? { [K in keyof T]: Jsonify<T[K]> }
      : T;

/** Falla si A (lo que sale de la API) no se puede usar como B (el contrato). */
type Conforms<A, B> = [A] extends [B] ? true : { error: "la API no cumple el contrato"; api: A; contrato: B };
const ok = <T extends true>() => undefined as unknown as T;

export const contractChecks = [
  ok<Conforms<Jsonify<PostView>, C.PostView>>(),
  ok<Conforms<Jsonify<UserCard>, C.UserCard>>(),
  ok<Conforms<Jsonify<Profile>, C.Profile>>(),
  ok<Conforms<Jsonify<Awaited<ReturnType<typeof getMyAccount>>>, C.MyAccount>>(),
  ok<Conforms<Jsonify<Suggestion>, C.Suggestion>>(),
  ok<Conforms<Jsonify<AudienceGroup>, C.AudienceGroup>>(),
  ok<Conforms<Jsonify<FollowRequest>, C.FollowRequest>>(),
  ok<Conforms<Jsonify<SongInfo>, C.SongInfo>>(),
  ok<Conforms<Jsonify<ArtistInfo>, C.ArtistInfo>>(),
  ok<Conforms<Jsonify<TrackSearchResult>, C.TrackSearchResult>>(),
  ok<Conforms<Jsonify<DiscoverTrack>, C.DiscoverTrack>>(),
  ok<Conforms<Jsonify<Awaited<ReturnType<typeof discoverPreview>>>, C.DiscoverPreview>>(),
  ok<Conforms<Jsonify<Playable>, C.Playable>>(),
  ok<Conforms<Jsonify<CollectionItem>, C.CollectionItem>>(),
  ok<Conforms<Jsonify<Discovery>, C.Discovery>>(),
  ok<Conforms<Jsonify<PrivacySettings>, C.PrivacySettings>>(),
  ok<Conforms<Jsonify<CommentView>, C.CommentView>>(),
  ok<Conforms<Jsonify<GifPage>, C.GifPage>>(),
  ok<Conforms<Jsonify<StaffMetrics>, C.StaffMetrics>>(),
  ok<Conforms<Jsonify<NewMember>, C.NewMember>>(),
  ok<Conforms<Jsonify<BadgeProgress>, C.BadgeProgress>>(),
  ok<Conforms<Jsonify<Badge>, C.Badge>>(),
  ok<Conforms<Jsonify<MyBadges>, C.MyBadges>>(),
  ok<Conforms<Jsonify<LyricsView>, C.LyricsView>>(),
  ok<Conforms<Jsonify<StaffTeam>, C.StaffTeam>>(),
  ok<Conforms<Jsonify<NotificationView>, C.NotificationView>>(),
  ok<Conforms<Jsonify<ArcoRequest>, C.ArcoRequest>>(),
  ok<Conforms<Jsonify<StaffArcoRequest>, C.StaffArcoRequest>>(),
  ok<Conforms<Jsonify<SearchResults>, C.SearchResults>>(),
  ok<Conforms<Jsonify<ReportItem>, C.ReportItem>>(),
  ok<Conforms<Jsonify<LogEntry>, C.LogEntry>>(),
  ok<Conforms<Jsonify<ProfileSpace>, C.ProfileSpace>>(),
  ok<Conforms<Jsonify<SpaceMedia>, C.SpaceMedia>>(),
  // Lo que envía la web debe ser aceptable para la API
  ok<Conforms<{ tiles: C.SpaceTileInput[] }, SpaceInput>>(),
] as const;
