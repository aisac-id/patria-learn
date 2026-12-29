/**
 * Mail through any SMTP server. Without one in the settings the site sends none, and works the same. Only this file uses
 * the library.
 */
import { siteName } from "../site";
import { settings } from "./settings";

export const sendsMail = () => Boolean(settings().SMTP_HOST);

/** In milliseconds, for each step. A mail server that doesn't answer isn't waited for longer. */
const patience = 15_000;

/** Throws when the mail server doesn't take it. The error can hold the address, so never write it down as it is. */
export async function sendMail({ to, subject, text }: { to: string; subject: string; text: string }) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = settings();
  // Only now, so a site that sends no mail never loads it.
  const { createTransport } = await import("nodemailer");
  await createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    // The password is never sent without encryption.
    requireTLS: SMTP_USER !== "",
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    connectionTimeout: patience,
    greetingTimeout: patience,
    socketTimeout: patience,
    disableFileAccess: true,
    disableUrlAccess: true,
  }).sendMail({
    from: { name: siteName, address: SMTP_FROM },
    // As an object it is one address, whatever is in it.
    to: { name: "", address: to },
    subject,
    text,
    // So nobody's "I'm on holiday" answers it.
    headers: { "Auto-Submitted": "auto-generated" },
  });
}
