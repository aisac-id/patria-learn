/**
 * The mails about a session, to the other of its two people. They say who, when and where to look, and the link to the
 * call once it is confirmed. What the two wrote stays on the site: a mail can't be taken back, and nobody can send more
 * than their name to a stranger through it.
 */
import { aliasedTable, and, count, eq, gt } from "drizzle-orm";
import { after } from "next/server";
import { limits } from "../limits";
import { siteName } from "../site";
import { clockAt, zoneName } from "../time-zone";
import { db } from "./db";
import { members, mentorProfiles, mentorshipBookings } from "./db/schema";
import { sendMail, sendsMail } from "./mail";
import type { Member } from "./permissions";
import { settings } from "./settings";

export type Told = "asked" | "confirmed" | "declined" | "cancelled" | "moved";

type Session = { startsAt: Date; endsAt: Date; timeZone: string; link: string };
/** The words of one mail. `by` did it, and `to` reads it. */
export function wordsFor(what: Told, { by, to, toMentor, session, site }: { by: string; to: string; toMentor: boolean; session: Session; site: string }) {
  const { startsAt, endsAt, timeZone, link } = session;
  const said = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(startsAt);
  const day = `${said({ weekday: "long" })}, ${said({ day: "numeric", month: "long", year: "numeric" })}`;
  const page = `${site}${toMentor ? "/my-mentorship" : "/my-sessions"}`;
  const { subject, next } = {
    asked: { subject: `${by} asks you for a session on ${day}`, next: `Read what it is about, and confirm or decline it:\n${page}\n\nThe time is held until you answer, or until it starts.` },
    confirmed: { subject: `${by} confirmed your session on ${day}`, next: `The call:\n${link}\n\nAdd it to your calendar, or cancel it:\n${page}` },
    declined: { subject: `${by} declined your session on ${day}`, next: `Look whether they left a note:\n${page}` },
    moved: { subject: `${by} moved your session to ${day}`, next: `Say whether that suits you:\n${page}\n\nThe time is held until you answer, or until it starts. The one before is free for others.` },
    cancelled: { subject: `${by} cancelled the session on ${day}`, next: `Read why:\n${page}` },
  }[what];
  const when = `${day}\n${clockAt(timeZone, +startsAt)} to ${clockAt(timeZone, +endsAt)}, as the clocks in ${zoneName(timeZone, startsAt)} show it`;
  return { subject, text: `Hello ${to},\n\n${subject}.\n\n${when}\n\n${next}\n\n--\n${siteName} sent this because of a session you have there. Answers to this mail aren't read.\n` };
}

/**
 * Tells the other person what a member did with a session, once the page has its answer. Nothing waits for the mail, and
 * when it fails the session stays as it is.
 */
export function tellOther(by: Member, booking: number, what: Told) {
  if (sendsMail()) after(() => tell(by, booking, what));
}

export async function tell(by: Member, booking: number, what: Told) {
  try {
    const mail = await mailAbout(by, booking, what);
    if (mail) await sendMail(mail);
  } catch (error) {
    // Only what kind of error: its words can hold the address, or who the session is with.
    const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown };
    console.error("A mail about a session wasn't sent:", [code, responseCode].filter(Boolean).join(" ") || "no reason given");
  }
}

const [mentor, student] = [aliasedTable(members, "mentor"), aliasedTable(members, "student")];
async function mailAbout(by: Member, booking: number, what: Told) {
  const [found] = await db()
    .select({
      startsAt: mentorshipBookings.startsAt,
      endsAt: mentorshipBookings.endsAt,
      link: mentorshipBookings.meetingUrl,
      timeZone: mentorProfiles.timeZone,
      mentor: { id: mentor.id, name: mentor.name, email: mentor.email },
      student: { id: student.id, name: student.name, email: student.email, timeZone: student.timeZone },
    })
    .from(mentorshipBookings)
    .innerJoin(mentor, eq(mentor.id, mentorshipBookings.mentorId))
    .innerJoin(student, eq(student.id, mentorshipBookings.studentId))
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, mentorshipBookings.mentorId))
    .where(eq(mentorshipBookings.id, booking));
  if (!found) return undefined;
  const { mentor: teaches, student: asked, ...session } = found;
  const toMentor = by.id === asked.id;
  if (toMentor && (await askedToday(teaches.id, asked.id)) > limits.requestsMailedPerDay) return undefined;
  const [from, to] = toMentor ? [asked, teaches] : [teaches, asked];
  // In the zone of who reads it, when they gave one.
  const timeZone = (!toMentor && asked.timeZone) || session.timeZone;
  return { to: to.email, ...wordsFor(what, { by: from.name, to: to.name, toMentor, session: { ...session, timeZone }, site: settings().SITE_ADDRESS }) };
}

async function askedToday(mentorId: string, studentId: string) {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000);
  const [found] = await db()
    .select({ total: count() })
    .from(mentorshipBookings)
    .where(and(eq(mentorshipBookings.mentorId, mentorId), eq(mentorshipBookings.studentId, studentId), gt(mentorshipBookings.createdAt, dayAgo)));
  return found!.total;
}
