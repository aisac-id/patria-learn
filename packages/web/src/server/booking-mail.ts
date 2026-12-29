/**
 * The mails about a session, to the other of its two people. They say who, when and where to look, and the link to the
 * call once it is confirmed. What the two wrote stays on the site: a mail can't be taken back, and nobody can send more
 * than their name to a stranger through it.
 */
import { and, count, eq, gt } from "drizzle-orm";
import { after } from "next/server";
import { limits } from "../limits";
import { peopleOf } from "./booking-people";
import { wordsFor, type Told } from "./booking-words";
import { db } from "./db";
import { mentorshipBookings } from "./db/schema";
import { sendMail, sendsMail, whyNot } from "./mail";
import type { Member } from "./permissions";
import { settings } from "./settings";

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
    console.error("A mail about a session wasn't sent:", whyNot(error));
  }
}

async function mailAbout(by: Member, booking: number, what: Told) {
  const found = await peopleOf(booking);
  if (!found) return undefined;
  const { mentor: teaches, student: asked, ...session } = found;
  const toMentor = by.id === asked.id;
  const [from, to] = toMentor ? [asked, teaches] : [teaches, asked];
  if (!to.wantsMail) return undefined;
  if (toMentor && (await askedToday(teaches.id, asked.id)) > limits.requestsMailedPerDay) return undefined;
  return { to: to.email, ...wordsFor(what, { by: from.name, to: to.name, toMentor, session: { ...session, timeZone: to.timeZone }, site: settings().SITE_ADDRESS }) };
}

async function askedToday(mentorId: string, studentId: string) {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60_000);
  const [found] = await db()
    .select({ total: count() })
    .from(mentorshipBookings)
    .where(and(eq(mentorshipBookings.mentorId, mentorId), eq(mentorshipBookings.studentId, studentId), gt(mentorshipBookings.createdAt, dayAgo)));
  return found!.total;
}
