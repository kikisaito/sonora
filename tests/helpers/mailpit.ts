/** Acceso a la bandeja local de Mailpit (http://localhost:8025) para las pruebas. */
const API = "http://localhost:8025/api/v1";

interface MailpitSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

export async function clearInbox(): Promise<void> {
  await fetch(`${API}/messages`, { method: "DELETE" });
}

/** Espera (hasta 3 s) un correo para `to` y devuelve asunto y texto. */
export async function waitForMail(to: string, subjectIncludes?: string): Promise<{ subject: string; text: string; html: string }> {
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${API}/search?query=${encodeURIComponent(`to:${to}`)}`);
    const body = (await res.json()) as { messages: MailpitSummary[] };
    const hit = body.messages.find((m) => !subjectIncludes || m.Subject.includes(subjectIncludes));
    if (hit) {
      const full = (await (await fetch(`${API}/message/${hit.ID}`)).json()) as { Subject: string; Text: string; HTML: string };
      return { subject: full.Subject, text: full.Text, html: full.HTML };
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No llegó ningún correo para ${to}${subjectIncludes ? ` con "${subjectIncludes}"` : ""}`);
}

export async function countMails(to: string): Promise<number> {
  const res = await fetch(`${API}/search?query=${encodeURIComponent(`to:${to}`)}`);
  return ((await res.json()) as { messages: unknown[] }).messages.length;
}
