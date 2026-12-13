/** Hashtags y menciones dentro de la descripción de un post. */

export interface ParsedMention {
  username: string;
  /** Posición en el texto (índice de JavaScript, UTF-16). */
  start: number;
  /** Longitud incluida la @. */
  length: number;
}

const HASHTAG = /(^|[^\p{L}\p{N}_&])#([\p{L}\p{N}_]{1,50})/gu;
const MENTION = /(^|[^\p{L}\p{N}_.@])@([a-zA-Z0-9_.]{3,30})/gu;
const MAX_HASHTAGS = 10;
const MAX_MENTIONS = 10;

/** Hashtags únicos (sin #, en minúsculas), máximo 10. */
export function extractHashtags(text: string): string[] {
  const tags = new Set<string>();
  for (const m of text.matchAll(HASHTAG)) {
    tags.add(m[2]!.toLowerCase());
    if (tags.size === MAX_HASHTAGS) break;
  }
  return [...tags];
}

/** Menciones con su posición, máximo 10. Un @ dentro de un email no cuenta. */
export function extractMentions(text: string): ParsedMention[] {
  const out: ParsedMention[] = [];
  for (const m of text.matchAll(MENTION)) {
    const username = m[2]!.toLowerCase().replace(/\.+$/, ""); // "@ana." al final de una frase
    if (username.length < 3) continue;
    out.push({ username, start: m.index! + m[1]!.length, length: username.length + 1 });
    if (out.length === MAX_MENTIONS) break;
  }
  return out;
}
