/**
 * Reminds both people of a confirmed session, a day and an hour before it starts, once each. A timer on the server runs
 * it as `ops send-reminders`: deploy/timers/reminders.sh
 */
import { and, asc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import { peopleOf } from "./booking-people";
import { wordsFor } from "./booking-words";
import { db } from "./db";
import { mentorshipBookings } from "./db/schema";
import { openMail, sendsMail, whyNot } from "./mail";
import { settings } from "./settings";

const hour = 3_600_000;
/** In hours. `before`: when each is due. `until`: from then on it would be nonsense. A timer that stood still for a while still sends the rest. */
const reminders = [
  { sentAt: "remindedDayAt", before: 24, until: 1 },
  { sentAt: "remindedHourAt", before: 1, until: 0 },
] as const;

const isDue = ({ sentAt, before, until }: (typeof reminders)[number], now: Date) =>
  and(
    eq(mentorshipBookings.status, "confirmed"),
    isNull(mentorshipBookings[sentAt]),
    gt(mentorshipBookings.startsAt, new Date(+now + until * hour)),
    lte(mentorshipBookings.startsAt, new Date(+now + before * hour)),
    // When they agreed on it later than that, they have just read about it.
    lte(mentorshipBookings.updatedAt, sql`${mentorshipBookings.startsAt} - make_interval(hours => ${before})`),
  );

/**
 * Sends what is due, and says how many mails that were. A session is marked first and written about after that, so
 * nobody is reminded twice, also when two of these run at once. A mail server that is away is noticed before anything
 * is marked, and then the next run does it.
 */
export async function sendReminders(now = new Date()) {
  if (!sendsMail()) return "There is no mail server in the settings, so no reminders are sent.";
  const due = await db().select({ id: mentorshipBookings.id }).from(mentorshipBookings).where(or(...reminders.map((reminder) => isDue(reminder, now)))).orderBy(asc(mentorshipBookings.startsAt));
  if (!due.length) return "No session needs a reminder now.";
  const server = await openMail().catch((error: unknown) => {
    throw new Error(`The mail server can't be used now: ${whyNot(error)}. No reminder was sent, and the next run tries again.`);
  });
  const lost: string[] = [];
  let sent = 0;
  try {
    for (const { id } of due) {
      for (const mail of await claim(id, now)) await server.send(mail).then(() => sent++, (error: unknown) => lost.push(whyNot(error)));
    }
  } finally {
    server.close();
  }
  const did = `Sent ${sent} ${sent === 1 ? "reminder" : "reminders"}.`;
  if (lost.length) throw new Error(`${did} The mail server refused ${lost.length}: ${[...new Set(lost)].join(", ")}.`);
  return did;
}

/** Marks a session as reminded, and gives the mails for those of its two people who want them. None when it isn't due any more, or was marked meanwhile. */
async function claim(id: number, now: Date) {
  for (const reminder of reminders) {
    const marked = await db().update(mentorshipBookings).set({ [reminder.sentAt]: now }).where(and(eq(mentorshipBookings.id, id), isDue(reminder, now))).returning({ id: mentorshipBookings.id });
    const found = marked.length ? await peopleOf(id) : undefined;
    if (!found) continue;
    const { mentor, student, ...session } = found;
    return [
      { to: mentor, from: student, toMentor: true },
      { to: student, from: mentor, toMentor: false },
    ]
      .filter(({ to }) => to.wantsMail)
      .map(({ to, from, toMentor }) => ({ to: to.email, ...wordsFor("soon", { by: from.name, to: to.name, toMentor, session: { ...session, timeZone: to.timeZone }, site: settings().SITE_ADDRESS }) }));
  }
  return [];
}
