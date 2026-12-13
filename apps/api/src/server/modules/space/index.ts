/**
 * Módulo space: el espacio propio de cada perfil (fichas de canciones,
 * álbumes, artistas, encabezados y notas) y el estado de 24 h.
 * Dueño de: profile_tiles, profile_status.
 */
export {
  getSpace,
  saveSpace,
  setStatus,
  clearStatus,
  purgeExpiredStatuses,
  MAX_TILES,
  type SpaceTile,
  type ProfileSpace,
  type ProfileStatus,
  type SpaceInput,
  type StatusInput,
  type TileKind,
  type TileSize,
  type TileTheme,
} from "./service";
