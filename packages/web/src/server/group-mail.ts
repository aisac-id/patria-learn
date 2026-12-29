/**
 * The mails about a session for many: to who takes a seat, and to everyone who has one when its mentor changes the time
 * or the link, or calls it off. They hold its name, when it is and the link to the call. Why it was called off stays on
 * the site. Like `booking-people.ts` this reads email addresses, and gives none to a page.
 */
import { and, asc, eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { groupSessionPath } from "../address";
import { groupWordsFor } from "./booking-words";
import { db } from "./db";
import { groupSessionRsvps, groupSessions, members, mentorProfiles, studentProfiles } from "./db/schema";
import { openMail, sendsMail, whyNot } from "./mail";
import { settings } from "./settings";

type Told = Parameters<typeof groupWordsFor>[0];

/** Once the page has its answer. Nothing waits for the mails, and when one fails the session stays as it is. `only`: just this member. */
export function tellSeats(sessionId: number, what: Told, only?: string) {
  if (sendsMail()) after(() => tell(sessionId, what, only));
}

async function tell(sessionId: number, what: Told, only?: string) {
  try {
    const mails = await mailsTo(sessionId, what, only);
    if (!mails.length) return;
    const server = await openMail();
    try {
      // One that is refused, such as for an address that is gone, holds nobody else up.
      for (const mail of mails) await server.send(mail).catch(unsent);
    } finally {
      server.close();
    }
  } catch (error) {
    unsent(error);
  }
}
const unsent = (error: unknown) => console.error("A mail about a group session wasn't sent:", whyNot(error));

/** Whoever has a seat and wants mail, in the order they took it. */
async function mailsTo(sessionId: number, what: Told, only?: string) {
  const [session] = await db()
    .select({ id: groupSessions.id, title: groupSessions.title, startsAt: groupSessions.startsAt, endsAt: groupSessions.endsAt, link: groupSessions.meetingUrl, by: members.name, timeZone: mentorProfiles.timeZone })
    .from(groupSessions)
    .innerJoin(members, eq(members.id, groupSessions.mentorId))
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, groupSessions.mentorId))
    .where(eq(groupSessions.id, sessionId));
  if (!session) return [];
  const { by, title, timeZone, ...rest } = session;
  const people = await db()
    .select({ name: members.name, email: members.email, timeZone: members.timeZone })
    .from(groupSessionRsvps)
    .innerJoin(members, eq(members.id, groupSessionRsvps.memberId))
    .leftJoin(studentProfiles, eq(studentProfiles.memberId, members.id))
    .where(and(eq(groupSessionRsvps.sessionId, sessionId), eq(groupSessionRsvps.status, "going"), only === undefined ? undefined : eq(members.id, only), sql`coalesce(${studentProfiles.wantsMail}, true)`))
    .orderBy(asc(groupSessionRsvps.createdAt), asc(members.id));
  const page = settings().SITE_ADDRESS + groupSessionPath(session);
  // Who gave no time zone reads the mentor's.
  return people.map((to) => ({ to: to.email, ...groupWordsFor(what, { by, to: to.name, title, session: { ...rest, timeZone: to.timeZone ?? timeZone }, page }) }));
}
