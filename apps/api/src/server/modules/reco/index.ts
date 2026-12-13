/**
 * Módulo reco: recomendaciones. Es el único que conoce los algoritmos
 * (si un día se usa una BD de grafos, solo cambia este módulo).
 * Dueño de: user_genre_affinity, user_artist_affinity, user_similarity,
 * pymk_suggestions, pymk_dismissed, reco_queue.
 */
export { recomputeUser, processRecoQueue } from "./compute";
export { rankForYou, listSuggestions, dismissSuggestion, type Suggestion } from "./rank";
