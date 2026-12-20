/**
 * Módulo posts: publicar, editar texto y visibilidad, papelera, hashtags,
 * menciones por id, lectura "hidratada" y listados filtrados por can_view_post.
 * Dueño de: posts, post_audience, hashtags, post_hashtags, post_mentions.
 */
export {
  createPost,
  editPost,
  deletePost,
  restorePost,
  listTrash,
  purgeDeletedPosts,
  setPostHidden,
  moderationDeletePost,
  getVisiblePostRef,
  getPost,
  resolvePostId,
  uploadPostMedia,
  purgeOrphanPostMedia,
  pageOfVisiblePosts,
  listByAuthor,
  listRepostsByUser,
  listBySong,
  listByArtist,
  listByHashtag,
} from "./service";
export { hydratePosts, type PostView, type Visibility } from "./hydrate";
export { computePostColors } from "./colors";
export { extractHashtags, extractMentions } from "./text";
export type { CreatePostInput, EditPostInput } from "./schemas";
