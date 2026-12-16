/**
 * Módulo social: seguir, solicitudes, listas de seguidores/seguidos y
 * grupos de audiencia ("Amigos cercanos" y los que cree el usuario).
 * Dueño de: follows, audience_groups, audience_group_members.
 */
export {
  follow,
  unfollow,
  removeFollower,
  listFollowRequests,
  acceptFollowRequest,
  rejectFollowRequest,
  listFollowers,
  listFollowing,
  listMyGroups,
  createGroup,
  renameGroup,
  deleteGroup,
  listGroupMembers,
  addGroupMember,
  removeGroupMember,
  mutualsAmong,
  listMentionable,
  type FollowState,
  type FollowRequest,
  type AudienceGroup,
} from "./service";
