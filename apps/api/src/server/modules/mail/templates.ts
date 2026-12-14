/**
 * Plantillas de correo en HTML simple (compatibles con cualquier cliente).
 * Cada plantilla devuelve asunto, HTML y texto plano.
 */
export interface MailContent {
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, body: string): string {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#0e0e12;font-family:Segoe UI,Roboto,Arial,sans-serif;color:#f1f1f4">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table width="100%" style="max-width:520px;background:#17171d;border-radius:16px" cellpadding="0" cellspacing="0"><tr><td style="padding:32px">
<div style="font-size:22px;font-weight:800;margin-bottom:20px">♪ Sonora</div>
<h1 style="font-size:20px;margin:0 0 16px">${esc(title)}</h1>
${body}
<p style="color:#9a9aa8;font-size:12px;margin-top:32px">Recibes este correo porque tienes una cuenta en Sonora. Sonora nunca te pedirá tu contraseña ni códigos de verificación por correo: si alguien lo hace, es un intento de suplantación (phishing). Dudas sobre tus datos: privacidad@kikisait0.me</p>
</td></tr></table></td></tr></table></body></html>`;
}

const button = (url: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(url)}" style="background:#ff5c8a;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600;display:inline-block">${esc(label)}</a></p>
<p style="color:#9a9aa8;font-size:13px">Si el botón no funciona, copia este enlace:<br><span style="word-break:break-all">${esc(url)}</span></p>`;

export function verificationEmail(name: string, url: string): MailContent {
  return {
    subject: "Confirma tu correo en Sonora",
    html: layout(`Hola, ${name}`, `<p>Confirma tu correo para empezar a descubrir música.</p>${button(url, "Confirmar correo")}<p style="color:#9a9aa8;font-size:13px">El enlace caduca en 24 horas. Si no creaste esta cuenta, ignora este correo.</p>`),
    text: `Hola, ${name}.\n\nConfirma tu correo en Sonora: ${url}\n\nEl enlace caduca en 24 horas. Si no creaste esta cuenta, ignora este correo.`,
  };
}

export function welcomeEmail(name: string, appUrl: string): MailContent {
  const terms = `${appUrl}/terminos`;
  const privacy = `${appUrl}/privacidad`;
  return {
    subject: "¡Bienvenido a Sonora!",
    html: layout(
      `¡Bienvenido, ${name}!`,
      `<p>Ya puedes compartir las canciones que te mueven y descubrir lo que escucha la gente.</p>
${button(appUrl, "Abrir Sonora")}
<p>Al usar Sonora aceptas nuestros documentos:</p>
<ul><li><a href="${esc(terms)}" style="color:#ff5c8a">Términos de uso</a></li><li><a href="${esc(privacy)}" style="color:#ff5c8a">Aviso de privacidad</a></li></ul>`,
    ),
    text: `¡Bienvenido a Sonora, ${name}!\n\nAbre la app: ${appUrl}\n\nTérminos de uso: ${terms}\nPolítica de privacidad: ${privacy}`,
  };
}

export function passwordResetEmail(name: string, url: string): MailContent {
  return {
    subject: "Restablece tu contraseña de Sonora",
    html: layout(`Hola, ${name}`, `<p>Pediste restablecer tu contraseña.</p>${button(url, "Elegir nueva contraseña")}<p style="color:#9a9aa8;font-size:13px">Si no lo pediste tú, ignora este correo: tu contraseña no cambiará.</p>`),
    text: `Hola, ${name}.\n\nRestablece tu contraseña de Sonora: ${url}\n\nSi no lo pediste tú, ignora este correo.`,
  };
}
