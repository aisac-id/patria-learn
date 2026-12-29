/**
 * Tells members that a mentor they saved has free times, when they asked for that. The timer of the reminders looks every
 * 10 minutes, as `ops send-reminders`. So it doesn't matter why there is a free time now: the mentor opened, gave more
 * hours, or a session was cancelled. And opening and closing again and again sends nothing by itself.
 */
import { and, eq, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { mentorPath } from "../address";
import { limits } from "../limits";
import { mentorStarts } from "./availability";
import { openingWordsFor } from "./booking-words";
import { db } from "./db";
import { members, mentorProfiles, savedMentors, studentProfiles } from "./db/schema";
import { openMail, sendsMail, whyNot } from "./mail";
import { isShown } from "./mentors";
import { offeredBy } from "./session-types";
import { settings } from "./settings";

/** Who waits for a mail, wants mail at all, and didn't get one about this mentor lately. */
const waits = (now: Date) =>
  and(
    eq(savedMentors.tellMe, true),
    or(isNull(savedMentors.toldAt), lt(savedMentors.toldAt, new Date(+now - limits.openingsQuietDays * 86_400_000))),
    notExists(db().select({ one: sql`1` }).from(studentProfiles).where(and(eq(studentProfiles.memberId, savedMentors.memberId), eq(studentProfiles.wantsMail, false)))),
  );

/** Whether someone could book them now, with what they offer. */
async function hasTimes({ id, sessionMinutes }: { id: string; sessionMinutes: number }, now: Date) {
  const offered = await offeredBy(id);
  const starts = await mentorStarts(id, offered.length ? offered.map(({ minutes }) => minutes) : [sessionMinutes], now);
  return Object.values(starts).some((all) => all.length > 0);
}

/** Sends what is due, and says how many mails that were. Each wish is taken off the list first and written about after that, so nobody is told twice. */
export async function tellOpenings(now = new Date()) {
  if (!sendsMail()) return "";
  const asked = await db()
    .selectDistinct({ id: members.id, name: members.name, sessionMinutes: mentorProfiles.sessionMinutes })
    .from(savedMentors)
    .innerJoin(members, eq(members.id, savedMentors.mentorId))
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, savedMentors.mentorId))
    .where(and(isShown, eq(mentorProfiles.open, true), waits(now)));
  const free: typeof asked = [];
  for (const mentor of asked) if (await hasTimes(mentor, now)) free.push(mentor);
  if (!free.length) return "Nobody waits for a mentor who has free times now.";
  const server = await openMail().catch((error: unknown) => {
    throw new Error(`The mail server can't be used now: ${whyNot(error)}. Nobody was told about free times, and the next run tries again.`);
  });
  const lost: string[] = [];
  let sent = 0;
  try {
    for (const { id, name } of free) {
      const told = await db().update(savedMentors).set({ tellMe: false, toldAt: now }).from(members).where(and(eq(members.id, savedMentors.memberId), eq(savedMentors.mentorId, id), waits(now))).returning({ to: members.email, name: members.name });
      const page = `${settings().SITE_ADDRESS}${mentorPath(id)}#book`;
      for (const { to, name: reader } of told) await server.send({ to, ...openingWordsFor({ mentor: name, to: reader, page }) }).then(() => sent++, (error: unknown) => lost.push(whyNot(error)));
    }
  } finally {
    server.close();
  }
  const did = `Told ${sent} ${sent === 1 ? "member" : "members"} about free times.`;
  if (lost.length) throw new Error(`${did} The mail server refused ${lost.length}: ${[...new Set(lost)].join(", ")}.`);
  return did;
}
