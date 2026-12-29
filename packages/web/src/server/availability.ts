/** When a mentor has time: the hours they give, which only they see, and the free times that come out of them and of what is booked. */
import { and, asc, eq, gt, gte, ne, or } from "drizzle-orm";
import { z } from "zod";
import { authorFrom } from "../address";
import { limits, sessionLengths } from "../limits";
import { dateAt, knownZone } from "../time-zone";
import { db } from "./db";
import { groupSessions, members, mentorAvailability, mentorAvailabilityOverrides, mentorProfiles, mentorshipBookings } from "./db/schema";
import { isShown } from "./mentors";
import { mentorOnly, type Member } from "./permissions";
import { lengthOf } from "./session-types";
import { freeSlots, type Hours, type Range, type Slot } from "./slots";
import { saving, type Refusal } from "./writing";

export const settings = {
  timeZone: mentorProfiles.timeZone,
  sessionMinutes: mentorProfiles.sessionMinutes,
  pauseMinutes: mentorProfiles.pauseMinutes,
  noticeHours: mentorProfiles.noticeHours,
  daysAhead: mentorProfiles.daysAhead,
  perDay: mentorProfiles.perDay,
  perWeek: mentorProfiles.perWeek,
};

/** The database, or a change that is under way in it. */
type From = Pick<ReturnType<typeof db>, "select">;

/** The week, Monday first, and the days that differ from a date on. */
async function hoursOf(from: From, mentorId: string, since: string) {
  const weekly = await from.select().from(mentorAvailability).where(eq(mentorAvailability.mentorId, mentorId)).orderBy(asc(mentorAvailability.from));
  const differ = await from
    .select()
    .from(mentorAvailabilityOverrides)
    .where(and(eq(mentorAvailabilityOverrides.mentorId, mentorId), gte(mentorAvailabilityOverrides.date, since)))
    .orderBy(asc(mentorAvailabilityOverrides.date), asc(mentorAvailabilityOverrides.from));
  const week = Array.from({ length: 7 }, (_, day) => weekly.filter((row) => row.day === day).map(({ from, to }): Range => ({ from, to })));
  const days = new Map<string, Range[]>();
  for (const { date, from, to } of differ) days.set(date, [...(days.get(date) ?? []), ...(from !== null && to !== null ? [{ from, to }] : [])]);
  return { week, days };
}

/** A mentor's own hours, without the days that are over. Undefined before they saved their page the first time. */
export async function myHours(member: Member, now = new Date()) {
  mentorOnly(member);
  const [found] = await db().select({ ...settings, open: mentorProfiles.open, suspendedAt: mentorProfiles.suspendedAt, revision: mentorProfiles.revision }).from(mentorProfiles).where(eq(mentorProfiles.memberId, member.id));
  if (!found) return undefined;
  const { open, suspendedAt, revision, ...own } = found;
  const { week, days } = await hoursOf(db(), member.id, dateAt(own.timeZone, now.getTime()));
  return { hours: { ...own, week, days: [...days].map(([date, ranges]) => ({ date, ranges })) }, open, suspended: suspendedAt !== null, revision };
}
export type MyHours = NonNullable<Awaited<ReturnType<typeof myHours>>>["hours"];

const range = z.object({ from: z.int().min(0).max(1439), to: z.int().min(1).max(1440) });
/** In order, none over another. More than fit into a day can't be that, so it isn't even looked at. */
const ranges = z
  .array(range)
  .max((24 * 60) / sessionLengths[0])
  .transform((all) => [...all].sort((a, b) => a.from - b.from))
  .refine((all) => all.every(({ from }, at) => !at || all[at - 1]!.to <= from));
/** The database has no year 0, which this text could name. */
const date = z.iso.date().refine((text) => text >= "2000");
const hours = saving
  .extend({
    timeZone: z.string().transform(knownZone).pipe(z.string()),
    sessionMinutes: z.literal(sessionLengths),
    pauseMinutes: z.int().min(0).max(limits.pauseMinutes),
    noticeHours: z.int().min(1).max(limits.noticeHours),
    daysAhead: z.int().min(1).max(limits.daysAhead),
    // Null, or left out by a page from before there was one: as many as fit.
    perDay: z.int().min(1).max(limits.sessionsPerDay).nullable().default(null),
    perWeek: z.int().min(1).max(limits.sessionsPerWeek).nullable().default(null),
    week: z.array(ranges).length(7),
    days: z.array(z.object({ date, ranges })).max(limits.daysThatDiffer),
  })
  .refine(({ daysAhead, noticeHours }) => daysAhead * 24 > noticeHours)
  .refine(({ week }) => week.flat().length <= limits.hoursPerWeek)
  .refine(({ days }) => new Set(days.map(({ date }) => date)).size === days.length)
  // A time too short for a session would never be offered, and they would wonder why.
  .refine(({ week, days, sessionMinutes }) => [...week, ...days.map((day) => day.ranges)].flat().every(({ from, to }) => to - from >= sessionMinutes));

/**
 * Saves a mentor's hours, all of them at once. It shares its revision with their page, because both change the time zone
 * and the length of a session: so "changed" also when the page was saved since. "gone" without a page.
 */
export async function saveHours(member: Member, input: unknown): Promise<{ ok: true; revision: number } | { ok: false; why: Refusal }> {
  mentorOnly(member);
  const { success, data } = hours.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const { revision, save, by: _, week, days, ...own } = data;
  return db().transaction(async (tx) => {
    // As when they save their page: one after the other.
    await tx.select({ id: members.id }).from(members).where(eq(members.id, member.id)).for("no key update");
    const [now] = await tx.select({ revision: mentorProfiles.revision, lastSave: mentorProfiles.lastSave }).from(mentorProfiles).where(eq(mentorProfiles.memberId, member.id));
    if (!now) return { ok: false, why: "gone" };
    // Saved before, and only the answer got lost.
    if (now.lastSave === save) return { ok: true, revision: revision + 1 };
    if (now.revision !== revision) return { ok: false, why: "changed" };

    const mentorId = member.id;
    await tx.update(mentorProfiles).set({ ...own, revision: revision + 1, lastSave: save, updatedAt: new Date() }).where(eq(mentorProfiles.memberId, mentorId));
    await tx.delete(mentorAvailability).where(eq(mentorAvailability.mentorId, mentorId));
    await tx.delete(mentorAvailabilityOverrides).where(eq(mentorAvailabilityOverrides.mentorId, mentorId));
    const weekly = week.flatMap((all, day) => all.map((one) => ({ mentorId, day, ...one })));
    const differ = days.flatMap(({ date, ranges }) => (ranges.length ? ranges.map((one) => ({ mentorId, date, available: true, ...one })) : [{ mentorId, date, available: false }]));
    if (weekly.length) await tx.insert(mentorAvailability).values(weekly);
    if (differ.length) await tx.insert(mentorAvailabilityOverrides).values(differ);
    return { ok: true, revision: revision + 1 };
  });
}

/** Which bookings hold their time. A request that nobody answered before it started holds nothing any more. */
export const holdsTime = (now: Date) => or(eq(mentorshipBookings.status, "confirmed"), and(eq(mentorshipBookings.status, "pending"), gt(mentorshipBookings.startsAt, now)));

type Rules = Omit<Hours, "week" | "days"> & { id: string };
type Window = { from?: Date; to?: Date };
/** Reads all that the free times of a mentor come out of, and then works them out for any length of a session. `moving`: a booking that gives its own time back. */
async function freeTimesOf(from: From, mentor: Rules, now: Date, moving?: number) {
  const hours = await hoursOf(from, mentor.id, dateAt(mentor.timeZone, now.getTime()));
  // From more than a week ago on, because the sessions since Monday count for the most in this week.
  const booked = await from
    .select({ startsAt: mentorshipBookings.startsAt, endsAt: mentorshipBookings.endsAt, status: mentorshipBookings.status })
    .from(mentorshipBookings)
    .where(and(eq(mentorshipBookings.mentorId, mentor.id), or(holdsTime(now), eq(mentorshipBookings.status, "completed")), gt(mentorshipBookings.endsAt, new Date(+now - 8 * 86_400_000)), moving === undefined ? undefined : ne(mentorshipBookings.id, moving)));
  // The shortest notice is as long as the longest pause, so one that is over is never too close to a free time.
  // A session for many takes the mentor's time too, but isn't one of those they set a most for.
  const planned = await from.select({ startsAt: groupSessions.startsAt, endsAt: groupSessions.endsAt }).from(groupSessions).where(and(eq(groupSessions.mentorId, mentor.id), eq(groupSessions.status, "scheduled"), gt(groupSessions.endsAt, new Date(+now - 86_400_000))));
  const busy = [...booked.filter(({ status }) => status !== "completed"), ...planned];
  const counted = booked.map(({ startsAt }) => startsAt);
  return (sessionMinutes: number, asked: Window = {}): Slot[] => freeSlots({ ...mentor, ...hours, sessionMinutes }, { ...asked, now, busy, counted });
}

/** Whether someone may see them, and whether the mentor is open, is for whoever asks. */
export const freeTimes = async (from: From, mentor: Rules, { now, minutes = mentor.sessionMinutes, moving, ...asked }: Window & { now: Date; minutes?: number; moving?: number }) => (await freeTimesOf(from, mentor, now, moving))(minutes, asked);

/** What the free times of a mentor go by. Undefined when everyone gets a 404 for their page. */
async function rulesOf(id: string) {
  const [mentor] = await db()
    .select({ ...settings, id: members.id, open: mentorProfiles.open })
    .from(mentorProfiles)
    .innerJoin(members, eq(members.id, mentorProfiles.memberId))
    .where(and(isShown, eq(members.id, authorFrom(id) ?? "")));
  return mentor;
}

/**
 * The free times of a mentor, for everyone: none while they are closed. With a `type` they are as long as that is, and
 * else as long as the mentor's sessions usually are. Undefined when everyone gets a 404 for their page, and when they
 * don't offer that. It never says why a time isn't in it.
 */
export async function mentorSlots(id: string, { now = new Date(), type, ...asked }: Window & { now?: Date; type?: number } = {}): Promise<Slot[] | undefined> {
  const mentor = await rulesOf(id);
  const minutes = mentor && (type === undefined ? mentor.sessionMinutes : await lengthOf(db(), mentor.id, type));
  if (!mentor || minutes === undefined) return undefined;
  if (!mentor.open) return [];
  return freeTimes(db(), mentor, { ...asked, now, minutes });
}

/** When the free times of a mentor start, by the length of a session, for a page that lets someone pick one. */
export async function mentorStarts(id: string, lengths: number[], now = new Date()): Promise<Record<number, number[]>> {
  const mentor = await rulesOf(id);
  if (!mentor?.open) return {};
  const times = await freeTimesOf(db(), mentor, now);
  return Object.fromEntries(lengths.map((minutes) => [minutes, times(minutes).map(({ startsAt }) => +startsAt)]));
}
