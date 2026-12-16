/**
 * Módulo space: el espacio propio de cada perfil (fichas de canciones,
 * álbumes, artistas, encabezados, notas, fotos, GIFs y vídeos) y el estado de 24 h.
 * Dueño de: profile_tiles, profile_status, space_media, profile_backdrop.
 */
export {
  getSpace,
  saveSpace,
  setStatus,
  clearStatus,
  purgeExpiredStatuses,
  uploadSpaceMedia,
  purgeOrphanMedia,
  statusPlayable,
  setBackdrop,
  MAX_MEDIA,
  MAX_TILES,
  type SpaceTile,
  type ProfileSpace,
  type ProfileStatus,
  type SpaceInput,
  type StatusInput,
  type TileKind,
  type SpaceMedia,
  type SpaceMediaKind,
  type TileTheme,
  type ProfileBackdrop,
  type BackdropInput,
} from "./service";
