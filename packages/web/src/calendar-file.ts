/**
 * A session as a file that every calendar opens: RFC 5545. It names nobody by email address, so it has no organiser and
 * no guests. Calendars know those by their address.
 */
import { siteName } from "./site";

export type CalendarSession = {
  id: number;
  mentor: string;
  student: string;
  startsAt: Date;
  endsAt: Date;
  purpose: string;
  /** What the mentor offers that it is, such as "Code review". */
  kind: string | null;
  /** An http or https address, or empty. */
  link: string;
  revision: number;
  changedAt: Date;
};

/** "20270114T120000Z" */
const utc = (moment: Date) => `${moment.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
/** In a text, these mean something. */
const text = (said: string) =>
  said
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/\p{Cc}/gu, " ");

/** A line has at most 75 bytes, and goes on after a line break and a space. No letter is cut in two. */
function folded(line: string) {
  const parts = [""];
  let room = 75;
  for (const letter of line) {
    const size = Buffer.byteLength(letter);
    if (size > room) {
      parts.push("");
      // The space in front counts too.
      room = 74;
    }
    parts[parts.length - 1] += letter;
    room -= size;
  }
  return parts.join("\r\n ");
}

type Entry = Pick<CalendarSession, "startsAt" | "endsAt" | "link" | "revision" | "changedAt"> & {
  /** What tells it from every other entry of this site. */
  name: string;
  title: string;
  about: string;
};
/** `host`: the site's own, so that no other calendar entry in the world has the same name. */
function entryFile({ name, title, about, startsAt, endsAt, link, revision, changedAt }: Entry, host: string) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${siteName}//Sessions//EN`,
    "BEGIN:VEVENT",
    // The same each time, so a file that is opened again changes the entry and adds none.
    `UID:${name}@${host}`,
    `SEQUENCE:${revision}`,
    `DTSTAMP:${utc(changedAt)}`,
    `DTSTART:${utc(startsAt)}`,
    `DTEND:${utc(endsAt)}`,
    `SUMMARY:${text(title)}`,
    `DESCRIPTION:${text(link ? `${about}\n\n${link}` : about)}`,
    ...(link ? [`LOCATION:${text(link)}`, `URL:${link}`] : []),
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${folded(line)}\r\n`).join("");
}

export const calendarFile = ({ id, mentor, student, purpose, kind, ...session }: CalendarSession, host: string) =>
  entryFile({ ...session, name: `session-${id}`, title: `${kind ?? "Session"}: ${student} and ${mentor}`, about: purpose }, host);

/** The same for a session of one mentor with many. It doesn't say who else has a seat. */
export const groupCalendarFile = ({ id, mentor, title, description, ...session }: Omit<Entry, "name" | "about"> & { id: number; mentor: string; description: string }, host: string) =>
  entryFile({ ...session, name: `group-session-${id}`, title: `${title}, with ${mentor}`, about: description }, host);
