/**
 * Módulo mail: correos de la app.
 * - Con RESEND_API_KEY: API HTTPS de Resend (producción; Railway bloquea el SMTP salvo en Pro).
 * - Sin ella: SMTP (Mailpit en local y en las pruebas).
 */
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../../core/env";
import { sendWithResend } from "./resend";
import { passwordResetEmail, verificationEmail, welcomeEmail, type MailContent } from "./templates";

let transporter: Transporter | undefined;

function transport(): Transporter {
  if (!transporter) {
    const e = env();
    transporter = nodemailer.createTransport({
      host: e.SMTP_HOST,
      port: e.SMTP_PORT,
      secure: e.SMTP_PORT === 465,
      // Sin contraseña no se intenta autenticar (Mailpit no la necesita; nodemailer fallaría)
      auth: e.SMTP_USER && e.SMTP_PASSWORD ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } : undefined,
    });
  }
  return transporter;
}

async function send(to: string, content: MailContent): Promise<void> {
  const e = env();
  if (e.RESEND_API_KEY) return sendWithResend(e.RESEND_API_KEY, { from: e.MAIL_FROM, to, ...content });
  if (!e.SMTP_HOST) throw new Error("No hay forma de enviar correos: configura RESEND_API_KEY o SMTP_HOST");
  await transport().sendMail({ from: e.MAIL_FROM, to, ...content });
}

export function sendVerificationEmail(to: string, name: string, url: string): Promise<void> {
  return send(to, verificationEmail(name, url));
}

export function sendWelcomeEmail(to: string, name: string): Promise<void> {
  return send(to, welcomeEmail(name, env().WEB_URL));
}

export function sendPasswordResetEmail(to: string, name: string, url: string): Promise<void> {
  return send(to, passwordResetEmail(name, url));
}
