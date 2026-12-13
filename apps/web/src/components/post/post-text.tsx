import Link from "next/link";
import type { PostView } from "@/lib/types";

/**
 * Descripción con @menciones (enlazadas por ID: siempre muestran el
 * @usuario actual) y #hashtags. Todo se pinta como texto (React escapa el
 * contenido): no se inserta HTML.
 */
export function PostText({ post }: { post: Pick<PostView, "description" | "mentions"> }) {
  const text = post.description ?? "";
  if (!text) return null;
  const parts: React.ReactNode[] = [];
  let i = 0;
  const mentions = [...post.mentions].sort((a, b) => a.start - b.start);
  const pushText = (s: string, key: string) => {
    // #hashtags dentro de los tramos de texto
    s.split(/(#[\p{L}\p{N}_]{1,50})/u).forEach((chunk, j) => {
      if (/^#[\p{L}\p{N}_]+$/u.test(chunk)) {
        parts.push(
          <Link key={`${key}-${j}`} href={`/tag/${encodeURIComponent(chunk.slice(1).toLowerCase())}`} className="font-semibold underline decoration-current/30 underline-offset-2 hover:decoration-current">
            {chunk}
          </Link>,
        );
      } else if (chunk) parts.push(chunk);
    });
  };
  for (const m of mentions) {
    if (m.start < i) continue;
    pushText(text.slice(i, m.start), `t${i}`);
    parts.push(
      <Link key={`m${m.start}`} href={`/u/${m.username}`} className="font-semibold underline decoration-current/30 underline-offset-2 hover:decoration-current">
        @{m.username}
      </Link>,
    );
    i = m.start + m.length;
  }
  pushText(text.slice(i), `t${i}`);
  // Tamaño y tipografía los pone quien lo contiene (estilo de la tarjeta)
  return <p className="whitespace-pre-wrap break-words">{parts}</p>;
}
