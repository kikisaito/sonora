// Tipos compartidos con el servidor (solo tipos: no se envía código del servidor al navegador)
export type { PostView } from "@/server/modules/posts";
export type { Profile, UserCard } from "@/server/modules/users";
export type { Page } from "@/server/core/pagination";
export type { Suggestion } from "@/server/modules/reco";
export type { TrackSearchResult, Playable, SongInfo, ArtistInfo } from "@/server/modules/catalog";
export type { AudienceGroup, FollowRequest } from "@/server/modules/social";
export type { CollectionItem } from "@/server/modules/interactions";
export type { SearchResults } from "@/server/modules/search";
export type { ReportItem, LogEntry } from "@/server/modules/moderation";

export interface MyAccount {
  id: string;
  email: string;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  isPrivate: boolean;
  role: "user" | "admin" | "dev";
  onboarded: boolean;
  mustAcceptTerms: boolean;
  mfaEnabled: boolean;
  accentColor: string | null;
  mustEnableMfa: boolean;
  nextUsernameChangeAt: string | null;
}

export interface Genre {
  id: number;
  name: string;
  slug: string;
}
