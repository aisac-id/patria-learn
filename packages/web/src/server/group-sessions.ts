/**
 * Sessions of one mentor with many. Everyone reads about them; the link to the call is only for the mentor and for who
 * has a seat. The session's own row is locked while seats are counted, so there are never more people than seats.
 * docs/decisions/021-group-sessions.md
 */
import { and, asc, count, desc, eq, gt, lt, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { authorFrom } from "../address";
import { groupLengths, limits } from "../limits";
import { cleanLine, cleanText } from "../text";
import { webAddress } from "../web-address";
import { holdsTime } from "./availability";
import { isPublished } from "./courses";
import { db } from "./db";
import { courses, groupSessionRsvps, groupSessions, members, mentorProfiles, mentorshipBookings, topics } from "./db/schema";
import { tellSeats } from "./group-mail";
import { isShown } from "./mentors";
import { mentorOnly, NotAllowed, type Member } from "./permissions";
import { saving } from "./writing";

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
type No<Why> = { ok: false; why: Why };

const id = z.int().positive().max(2_147_483_647).nullable();
const moment = z.iso.datetime({ offset: true }).transform((text) => new Date(text));
const written = saving
  .extend({
    title: z.string().transform(cleanLine).pipe(z.string().min(1).max(limits.groupTitle)),
    description: z.string().transform(cleanText).pipe(z.string().min(1).max(limits.groupText)),
    startsAt: moment,
    endsAt: moment,
    capacity: z.int().min(1).max(limits.groupSeats),
    link: z.string().max(limits.link).transform((text) => webAddress(text)).pipe(z.string().min(1)),
    topic: id,
    course: id,
  })
  .refine(({ startsAt, endsAt }) => (groupLengths as readonly number[]).includes((+endsAt - +startsAt) / 60_000));
export type GroupSessionInput = z.input<typeof written>;

/** Ahead, or running now. */
const isAhead = (now: Date) => and(eq(groupSessions.status, "scheduled"), gt(groupSessions.endsAt, now));
const goes = eq(groupSessionRsvps.status, "going");
const going = sql<number>`(select count(*)::int from ${groupSessionRsvps} where ${groupSessionRsvps.sessionId} = ${groupSessions.id} and ${groupSessionRsvps.status} = 'going')`;

/** Holds the mentor's page, as booking a session with them does, so nothing else takes a time of theirs meanwhile. False without a page that everyone sees. */
async function holdPage(tx: Tx, member: Member) {
  const [page] = await tx
    .select({ id: mentorProfiles.memberId })
    .from(mentorProfiles)
    .innerJoin(members, eq(members.id, mentorProfiles.memberId))
    .where(and(isShown, eq(mentorProfiles.memberId, member.id)))
    .for("update", { of: mentorProfiles });
  return page !== undefined;
}

type Written = z.output<typeof written>;
/** Why this can't be one of their sessions, if so. */
async function problemOf(tx: Tx, member: Member, { startsAt, endsAt, course, topic }: Written, now: Date, own?: number): Promise<"invalid" | "slot-taken" | undefined> {
  if (startsAt <= now || +startsAt > +now + limits.groupDaysAhead * 86_400_000) return "invalid";
  if (course !== null && !(await tx.$count(courses, and(isPublished, eq(courses.id, course), eq(courses.authorId, member.id))))) return "invalid";
  if (topic !== null && !(await tx.$count(topics, and(eq(topics.id, topic), eq(topics.hidden, false))))) return "invalid";
  const booked = await tx.$count(mentorshipBookings, and(eq(mentorshipBookings.mentorId, member.id), holdsTime(now), lt(mentorshipBookings.startsAt, endsAt), gt(mentorshipBookings.endsAt, startsAt)));
  const planned = await tx.$count(
    groupSessions,
    and(eq(groupSessions.mentorId, member.id), eq(groupSessions.status, "scheduled"), lt(groupSessions.startsAt, endsAt), gt(groupSessions.endsAt, startsAt), own === undefined ? undefined : ne(groupSessions.id, own)),
  );
  return booked || planned ? "slot-taken" : undefined;
}
const values = ({ title, description, startsAt, endsAt, capacity, link, topic, course, save }: Written) => ({ title, description, startsAt, endsAt, capacity, meetingUrl: link, topicId: topic, courseId: course, lastSave: save });

/** Plans a session for many. "gone" without a page that everyone sees, and "slot-taken" when the mentor has something else then. The same save again plans nothing new. */
export async function planGroupSession(member: Member, input: unknown): Promise<{ ok: true; id: number } | No<"invalid" | "gone" | "slot-taken" | "too-many">> {
  mentorOnly(member);
  const { success, data } = written.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  return db().transaction(async (tx) => {
    if (!(await holdPage(tx, member))) return { ok: false, why: "gone" };
    const [before] = await tx.select({ id: groupSessions.id }).from(groupSessions).where(and(eq(groupSessions.mentorId, member.id), eq(groupSessions.lastSave, data.save)));
    if (before) return { ok: true, id: before.id };
    const now = new Date();
    if ((await tx.$count(groupSessions, and(eq(groupSessions.mentorId, member.id), isAhead(now)))) >= limits.groupSessionsAhead) return { ok: false, why: "too-many" };
    const why = await problemOf(tx, member, data, now);
    if (why) return { ok: false, why };
    const [made] = await tx.insert(groupSessions).values({ mentorId: member.id, ...values(data) }).returning({ id: groupSessions.id });
    return { ok: true, id: made!.id };
  });
}

/** One of their own, held until the end of the change. */
async function ownOne(tx: Tx, member: Member, sessionId: number) {
  const [found] = await tx.select().from(groupSessions).where(eq(groupSessions.id, sessionId)).for("update");
  if (found && found.mentorId !== member.id) throw new NotAllowed();
  return found;
}

/**
 * Changes one that hasn't started. "full": more people have a seat than there would be. "too-many": its time or link
 * changed often enough while people had a seat. They hear about each time.
 */
export async function changeGroupSession(member: Member, sessionId: number, input: unknown): Promise<{ ok: true } | No<"invalid" | "gone" | "changed" | "slot-taken" | "full" | "too-many">> {
  mentorOnly(member);
  const { success, data } = written.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  let moves = false;
  const result = await db().transaction(async (tx): ReturnType<typeof changeGroupSession> => {
    const shown = await holdPage(tx, member);
    const found = await ownOne(tx, member, sessionId);
    if (!found || !shown) return { ok: false, why: "gone" };
    if (found.lastSave === data.save) return { ok: true };
    const now = new Date();
    if (found.revision !== data.revision || found.status !== "scheduled" || found.startsAt <= now) return { ok: false, why: "changed" };
    const why = await problemOf(tx, member, data, now, sessionId);
    if (why) return { ok: false, why };
    const seats = await tx.$count(groupSessionRsvps, and(eq(groupSessionRsvps.sessionId, sessionId), goes));
    if (data.capacity < seats) return { ok: false, why: "full" };
    const differs = seats > 0 && (+data.startsAt !== +found.startsAt || +data.endsAt !== +found.endsAt || data.link !== found.meetingUrl);
    if (differs && found.moves >= limits.groupMoves) return { ok: false, why: "too-many" };
    await tx.update(groupSessions).set({ ...values(data), moves: found.moves + Number(differs), revision: found.revision + 1, updatedAt: now }).where(eq(groupSessions.id, sessionId));
    moves = differs;
    return { ok: true };
  });
  if (moves) tellSeats(sessionId, "changed");
  return result;
}

const ending = z.discriminatedUnion("to", [
  saving.extend({ to: z.literal("cancelled"), reason: z.string().transform(cleanText).pipe(z.string().min(1).max(limits.sessionNote)) }),
  saving.extend({ to: z.literal("completed") }),
]);

/** Calls one off until it ends, or says that it took place once it started. Also for someone who isn't a mentor any more: people have a seat. */
export async function endGroupSession(member: Member, sessionId: number, input: unknown): Promise<{ ok: true } | No<"invalid" | "gone" | "changed">> {
  const { success, data } = ending.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  let isNew = false;
  const result = await db().transaction(async (tx): ReturnType<typeof endGroupSession> => {
    const found = await ownOne(tx, member, sessionId);
    if (!found) return { ok: false, why: "gone" };
    if (found.lastSave === data.save) return { ok: true };
    const now = new Date();
    const may = found.status === "scheduled" && (data.to === "cancelled" ? found.endsAt > now : found.startsAt <= now);
    if (found.revision !== data.revision || !may) return { ok: false, why: "changed" };
    await tx.update(groupSessions).set({ status: data.to, ...(data.to === "cancelled" && { cancelReason: data.reason }), revision: found.revision + 1, lastSave: data.save, updatedAt: now }).where(eq(groupSessions.id, sessionId));
    isNew = true;
    return { ok: true };
  });
  if (isNew && data.to === "cancelled") tellSeats(sessionId, "off");
  return result;
}

/** Takes a seat until the session ends. Again is fine. "full": others were first. */
export async function takeSeat(member: Member, sessionId: number): Promise<{ ok: true } | No<"gone" | "closed" | "full">> {
  let isFirst = false;
  const result = await db().transaction(async (tx): ReturnType<typeof takeSeat> => {
    // Everyone who wants a seat waits here for each other, so the last one goes to exactly one of them.
    const [found] = await tx
      .select({ mentorId: groupSessions.mentorId, capacity: groupSessions.capacity, status: groupSessions.status, endsAt: groupSessions.endsAt })
      .from(groupSessions)
      .innerJoin(members, eq(members.id, groupSessions.mentorId))
      .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, groupSessions.mentorId))
      .where(and(isShown, eq(groupSessions.id, sessionId)))
      .for("update", { of: groupSessions });
    if (!found) return { ok: false, why: "gone" };
    if (found.mentorId === member.id) throw new NotAllowed();
    if (found.status !== "scheduled" || found.endsAt <= new Date()) return { ok: false, why: "closed" };
    const all = await tx.select({ memberId: groupSessionRsvps.memberId, status: groupSessionRsvps.status }).from(groupSessionRsvps).where(eq(groupSessionRsvps.sessionId, sessionId));
    const seats = all.filter(({ status }) => status === "going");
    if (seats.some(({ memberId }) => memberId === member.id)) return { ok: true };
    if (seats.length >= found.capacity) return { ok: false, why: "full" };
    await tx.insert(groupSessionRsvps).values({ sessionId, memberId: member.id }).onConflictDoUpdate({ target: [groupSessionRsvps.sessionId, groupSessionRsvps.memberId], set: { status: "going", createdAt: new Date() } });
    isFirst = all.every(({ memberId }) => memberId !== member.id);
    return { ok: true };
  });
  // Not again for who gave theirs up and took one once more: pressing on and on would send as many mails.
  if (isFirst) tellSeats(sessionId, "seat", member.id);
  return result;
}

/** Gives a seat up, for someone else. Fine without one. "closed" once the session is over or called off: who was there stays as it was. */
export async function giveUpSeat(member: Member, sessionId: number): Promise<{ ok: true } | No<"gone" | "closed">> {
  return db().transaction(async (tx) => {
    const [found] = await tx.select({ status: groupSessions.status, endsAt: groupSessions.endsAt }).from(groupSessions).where(eq(groupSessions.id, sessionId)).for("update");
    if (!found) return { ok: false, why: "gone" };
    if (found.status !== "scheduled" || found.endsAt <= new Date()) return { ok: false, why: "closed" };
    await tx.update(groupSessionRsvps).set({ status: "cancelled" }).where(and(eq(groupSessionRsvps.sessionId, sessionId), eq(groupSessionRsvps.memberId, member.id)));
    return { ok: true };
  });
}

/** What everyone reads. The link isn't in it, and neither is who has a seat. */
const card = {
  id: groupSessions.id,
  title: groupSessions.title,
  description: groupSessions.description,
  startsAt: groupSessions.startsAt,
  endsAt: groupSessions.endsAt,
  capacity: groupSessions.capacity,
  going,
  status: groupSessions.status,
  cancelReason: groupSessions.cancelReason,
  revision: groupSessions.revision,
  changedAt: groupSessions.updatedAt,
  mentor: { id: members.id, name: members.name },
  /** The mentor's, for a page that doesn't know the reader's yet. */
  timeZone: mentorProfiles.timeZone,
  topic: { id: topics.id, name: topics.name },
  /** Only while everyone can read it. */
  course: { id: courses.id, title: courses.title },
};
const cards = () =>
  db()
    .select({ ...card, shown: sql<boolean>`(${isShown})` })
    .from(groupSessions)
    .innerJoin(members, eq(members.id, groupSessions.mentorId))
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, groupSessions.mentorId))
    .leftJoin(topics, eq(topics.id, groupSessions.topicId))
    .leftJoin(courses, and(eq(courses.id, groupSessions.courseId), isPublished))
    .$dynamic();

export const groupSessionsPerStep = 20;
async function listed(where: SQL | undefined, order: SQL[], steps: number) {
  const [found] = await db().select({ total: count() }).from(groupSessions).innerJoin(members, eq(members.id, groupSessions.mentorId)).innerJoin(mentorProfiles, eq(mentorProfiles.memberId, groupSessions.mentorId)).where(where);
  const total = found!.total;
  const shown = Math.min(Math.max(1, Number.isInteger(steps) ? steps : 1), Math.max(1, Math.ceil(total / groupSessionsPerStep)));
  return { sessions: total ? await cards().where(where).orderBy(...order, asc(groupSessions.id)).limit(shown * groupSessionsPerStep) : [], total, steps: shown };
}
export type GroupSession = Awaited<ReturnType<typeof listed>>["sessions"][number];

type Asked = { topicId?: number; mentorId?: string; courseId?: number; steps?: number };
/** What is ahead, the next first, for everyone. */
export const upcomingGroupSessions = ({ topicId, mentorId, courseId, steps = 1 }: Asked = {}, now = new Date()) =>
  listed(
    and(
      isShown,
      isAhead(now),
      topicId === undefined ? undefined : eq(groupSessions.topicId, topicId),
      mentorId === undefined ? undefined : eq(groupSessions.mentorId, authorFrom(mentorId) ?? ""),
      courseId === undefined ? undefined : eq(groupSessions.courseId, courseId),
    ),
    [asc(groupSessions.startsAt)],
    steps,
  );

/** What is ahead, for the sitemap. */
export const groupSessionAddresses = (most: number, now = new Date()) =>
  db()
    .select({ id: groupSessions.id, title: groupSessions.title })
    .from(groupSessions)
    .innerJoin(members, eq(members.id, groupSessions.mentorId))
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, groupSessions.mentorId))
    .where(and(isShown, isAhead(now)))
    .orderBy(asc(groupSessions.startsAt), asc(groupSessions.id))
    .limit(most);

/** How many are ahead of each topic, and in all. */
export async function countGroupSessions(now = new Date()) {
  const rows = await db()
    .select({ topicId: groupSessions.topicId, amount: count() })
    .from(groupSessions)
    .innerJoin(members, eq(members.id, groupSessions.mentorId))
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, groupSessions.mentorId))
    .where(and(isShown, isAhead(now)))
    .groupBy(groupSessions.topicId);
  return { all: rows.reduce((sum, { amount }) => sum + amount, 0), topics: new Map(rows.map(({ topicId, amount }) => [topicId, amount])) };
}

/**
 * One session, for whoever looks: undefined when there is none, or none for them. Everyone sees it while its mentor's
 * page is shown; its mentor and who has a seat always do. The link is only for those, until it ends.
 */
export async function groupSession(sessionId: number, reader?: Pick<Member, "id">, now = new Date()) {
  const [found] = await cards().where(eq(groupSessions.id, sessionId));
  if (!found) return undefined;
  const own = reader !== undefined && found.mentor.id === reader.id;
  const seat = reader !== undefined && !own && (await db().$count(groupSessionRsvps, and(eq(groupSessionRsvps.sessionId, sessionId), eq(groupSessionRsvps.memberId, reader.id), goes))) > 0;
  if (!found.shown && !own && !seat) return undefined;
  const joins = (own || seat) && found.status === "scheduled" && found.endsAt > now;
  const [link] = joins ? await db().select({ link: groupSessions.meetingUrl }).from(groupSessions).where(eq(groupSessions.id, sessionId)) : [];
  // Why it was called off is for who wanted to come.
  return { ...found, cancelReason: own || seat ? found.cancelReason : "", own, seat, link: link?.link ?? "" };
}

/** What a member has a seat in and isn't over, also when it was called off. The next first. */
export async function seatsOf(member: Member, now = new Date()) {
  return cards()
    .innerJoin(groupSessionRsvps, and(eq(groupSessionRsvps.sessionId, groupSessions.id), eq(groupSessionRsvps.memberId, member.id), goes))
    .where(and(gt(groupSessions.endsAt, now), ne(groupSessions.status, "completed")))
    .orderBy(asc(groupSessions.startsAt), asc(groupSessions.id));
}

/** A mentor's own, what is ahead first, with the names of who has a seat in the order they took it. */
export async function myGroupSessions(member: Member, steps = 1, now = new Date()) {
  const ahead = sql`(${isAhead(now)})`;
  const { sessions, ...rest } = await listed(eq(groupSessions.mentorId, member.id), [desc(ahead), asc(sql`case when ${ahead} then ${groupSessions.startsAt} end`), desc(groupSessions.startsAt)], steps);
  const seats = sessions.length
    ? await db()
        .select({ sessionId: groupSessionRsvps.sessionId, name: members.name })
        .from(groupSessionRsvps)
        .innerJoin(members, eq(members.id, groupSessionRsvps.memberId))
        .where(and(goes, sql`${groupSessionRsvps.sessionId} = any(${sql.param(sessions.map(({ id }) => id))})`))
        .orderBy(asc(groupSessionRsvps.createdAt), asc(members.id))
    : [];
  return { sessions: sessions.map((session) => ({ ...session, names: seats.filter(({ sessionId }) => sessionId === session.id).map(({ name }) => name) })), ...rest };
}

/** Whether they ever planned one. */
export const plannedAny = async (member: Member) => (await db().select({ id: groupSessions.id }).from(groupSessions).where(eq(groupSessions.mentorId, member.id)).limit(1)).length > 0;

/** What the form needs: the mentor's time zone, usual link and published courses. Undefined without a page that everyone sees. */
export async function planning(member: Member) {
  mentorOnly(member);
  const [page] = await db()
    .select({ timeZone: mentorProfiles.timeZone, link: mentorProfiles.meetingUrl })
    .from(mentorProfiles)
    .innerJoin(members, eq(members.id, mentorProfiles.memberId))
    .where(and(isShown, eq(mentorProfiles.memberId, member.id)));
  if (!page) return undefined;
  return { ...page, courses: await db().select({ id: courses.id, title: courses.title }).from(courses).where(and(isPublished, eq(courses.authorId, member.id))).orderBy(asc(courses.title), asc(courses.id)) };
}

/** One of their own to change, as it is stored. Undefined for anyone else, and once it started or was called off. */
export async function groupSessionToChange(member: Member, sessionId: number, now = new Date()) {
  const [found] = await db().select().from(groupSessions).where(and(eq(groupSessions.id, sessionId), eq(groupSessions.mentorId, member.id), eq(groupSessions.status, "scheduled"), gt(groupSessions.startsAt, now)));
  return found;
}
