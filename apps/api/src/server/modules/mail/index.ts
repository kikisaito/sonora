/**
 * Módulo mail: correos de la app por SMTP (Mailpit en local, Resend u otro
 * en producción; solo cambian las variables SMTP_*).
 */
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../../core/env";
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
  await transport().sendMail({ from: env().MAIL_FROM, to, ...content });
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
