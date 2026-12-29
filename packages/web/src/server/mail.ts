/**
 * Mail through any SMTP server. Without one in the settings the site sends none, and works the same. Only this file uses
 * the library.
 */
import { siteName } from "../site";
import { settings } from "./settings";

export const sendsMail = () => Boolean(settings().SMTP_HOST);

type Mail = { to: string; subject: string; text: string };

/** In milliseconds, for each step. A mail server that doesn't answer isn't waited for longer. */
const patience = 15_000;

function options() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = settings();
  return {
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
  };
}
/** Only when there is a mail, so a site that sends none never loads the library. */
const library = () => import("nodemailer");

const letter = ({ to, subject, text }: Mail) => ({
  from: { name: siteName, address: settings().SMTP_FROM },
  // As an object it is one address, whatever is in it.
  to: { name: "", address: to },
  subject,
  text,
  // So nobody's "I'm on holiday" answers it.
  headers: { "Auto-Submitted": "auto-generated" },
});

/** Throws when the mail server doesn't take it. The error can hold the address, so say only `whyNot`. */
export async function sendMail(mail: Mail) {
  const { createTransport } = await library();
  await createTransport(options()).sendMail(letter(mail));
}

/** For many mails one after the other. Throws when the mail server can't be reached or doesn't let the site in, before any mail is sent. */
export async function openMail() {
  const { createTransport } = await library();
  const server = createTransport({ ...options(), pool: true, maxConnections: 1 });
  try {
    await server.verify();
  } catch (error) {
    server.close();
    throw error;
  }
  return {
    async send(mail: Mail) {
      await server.sendMail(letter(mail));
    },
    close: () => server.close(),
  };
}

/** What kind of error it was, for the log. Its own words can hold an address, or who a session is with. */
export function whyNot(error: unknown) {
  const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown };
  return [code, responseCode].filter(Boolean).join(" ") || "no reason given";
}
