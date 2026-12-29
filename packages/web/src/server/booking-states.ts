/**
 * What becomes of a session after someone asked for it, and the lists of its two people. For everyone else, an admin
 * too, it doesn't exist. The states and who may bring a session there: docs/decisions/019-mentorship-booking.md
 */
import { aliasedTable, and, asc, desc, eq, gt, isNotNull, isNull, ne, not, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { canBecome, onlyFor, type Side } from "../booking-state";
import { limits } from "../limits";
import { cleanText } from "../text";
import { webAddress } from "../web-address";
import { holdsTime } from "./availability";
import { tellOther } from "./booking-mail";
import { hasWords, isPublished } from "./courses";
import { db } from "./db";
import { courses, lessons, members, mentorProfiles, mentorSessionTypes, mentorshipBookings, mentorshipReviews, studentProfiles, type bookingStates } from "./db/schema";
import { hasMentorPage, isShown } from "./mentors";
import { isMentor, NotAllowed, type Member } from "./permissions";
import { saving } from "./writing";

const words = (least: number, most: number = limits.sessionNote) => z.string().transform(cleanText).pipe(z.string().min(least).max(most));
const change = z.discriminatedUnion("to", [
  saving.extend({ to: z.literal("confirmed"), link: z.string().transform(webAddress).pipe(z.string().max(limits.link)), note: words(0) }),
  saving.extend({ to: z.literal("declined"), note: words(0) }),
  saving.extend({ to: z.literal("cancelled"), reason: words(1) }),
  saving.extend({ to: z.literal("completed") }),
  saving.extend({ to: z.literal("missed") }),
  // What the mentor wrote down about the call. Empty takes it away.
  saving.extend({ to: z.literal("noted"), notes: words(0, limits.sessionNotes) }),
  // The student says yes to a time the mentor picked. The link is there already.
  saving.extend({ to: z.literal("agreed") }),
]);
type Change = z.output<typeof change>;
export type BookingChange = z.input<typeof change>;

/** Which of a session's two people a member is. Undefined for everyone else, and for them it doesn't exist. */
export const sideOf = (member: Member, { mentorId, studentId }: { mentorId: string; studentId: string }): Side | undefined => (mentorId === member.id ? "mentor" : studentId === member.id ? "student" : undefined);
/** Who picked its time. */
export const pickedBy = ({ mentorId, movedBy }: { mentorId: string; movedBy: string | null }): Side => (movedBy === mentorId ? "mentor" : "student");

/** What a change writes. */
function written(change: Change, member: Member, now: Date) {
  if (change.to === "noted") return { notes: change.notes };
  if (change.to === "missed") return { missedAt: now };
  if (change.to === "completed") return { missedAt: null };
  if (change.to === "confirmed") return { meetingUrl: change.link, mentorNote: change.note };
  if (change.to === "declined") return { mentorNote: change.note };
  return change.to === "cancelled" ? { cancelReason: change.reason, cancelledBy: member.id } : {};
}

/** The state it has after that. */
function stateAfter(to: Change["to"], status: (typeof bookingStates)[number]) {
  if (to === "noted") return status;
  return to === "agreed" || to === "missed" ? "confirmed" : to;
}

/**
 * Confirms, declines, cancels or completes a session, marks it as missed, keeps the notes of the call, or agrees to the time it was moved to. Only its mentor and its
 * student find it. "changed": it isn't as the page showed it any more, or it can't be brought there now.
 */
export async function changeBooking(member: Member, id: number, input: unknown): Promise<{ ok: true } | { ok: false; why: "gone" | "invalid" | "changed" }> {
  const { success, data } = change.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  let isNew = false;
  const result = await db().transaction(async (tx): Promise<{ ok: true } | { ok: false; why: "gone" | "changed" }> => {
    const [found] = await tx.select().from(mentorshipBookings).where(eq(mentorshipBookings.id, id)).for("update");
    const by = found && sideOf(member, found);
    if (!by) return { ok: false, why: "gone" };
    if ((onlyFor(data.to) ?? by) !== by) throw new NotAllowed();
    // Changed before, and only the answer got lost.
    if (found.lastSave === data.save) return { ok: true };
    const now = new Date();
    if (found.revision !== data.revision || !canBecome(data.to, { ...found, pickedBy: pickedBy(found) }, by, now)) return { ok: false, why: "changed" };
    // It shows the student the link to the call.
    if (data.to === "confirmed" && !(await hasMentorPage(member.id, tx))) throw new NotAllowed();
    if (data.to === "agreed" && !(await hasMentorPage(found.mentorId, tx))) return { ok: false, why: "changed" };
    await tx
      .update(mentorshipBookings)
      .set({ ...written(data, member, now), status: stateAfter(data.to, found.status), revision: data.revision + 1, lastSave: data.save, updatedAt: now })
      .where(eq(mentorshipBookings.id, id));
    isNew = true;
    return { ok: true };
  });
  // Nobody has to do anything about one that is over.
  if (isNew && data.to !== "completed" && data.to !== "missed" && data.to !== "noted") tellOther(member, id, data.to === "agreed" ? "confirmed" : data.to);
  return result;
}

export const sessionsPerStep = 20;
const [mentor, student] = [aliasedTable(members, "mentor"), aliasedTable(members, "student")];

/** One of a member's lists: its first steps, and how many there are altogether. */
async function listed(which: SQL | undefined, order: SQL[], steps: number, side: Side) {
  const total = await db().$count(mentorshipBookings, which);
  const shown = Math.min(Math.max(1, Number.isInteger(steps) ? steps : 1), Math.max(1, Math.ceil(total / sessionsPerStep)));
  const sessions = await db()
    .select({
      id: mentorshipBookings.id,
      revision: mentorshipBookings.revision,
      status: mentorshipBookings.status,
      startsAt: mentorshipBookings.startsAt,
      endsAt: mentorshipBookings.endsAt,
      purpose: mentorshipBookings.purpose,
      kind: mentorSessionTypes.title,
      link: mentorshipBookings.meetingUrl,
      note: mentorshipBookings.mentorNote,
      reason: mentorshipBookings.cancelReason,
      notes: mentorshipBookings.notes,
      /** What the student said about it, for everyone. Null before that. */
      review: { comment: mentorshipReviews.comment, tags: mentorshipReviews.tags, hiddenAt: mentorshipReviews.hiddenAt },
      cancelledBy: mentorshipBookings.cancelledBy,
      movedBy: mentorshipBookings.movedBy,
      movedFrom: mentorshipBookings.movedFrom,
      moves: mentorshipBookings.moves,
      missedAt: mentorshipBookings.missedAt,
      mentor: { id: mentor.id, name: mentor.name },
      student: { id: student.id, name: student.name },
      about: { roleNow: studentProfiles.roleNow, goals: studentProfiles.goals, github: studentProfiles.github, linkedin: studentProfiles.linkedin, portfolio: studentProfiles.portfolio },
      /** Only while everyone can read it: after that its name may say something new. */
      course: { id: courses.id, title: courses.title },
      lesson: { id: lessons.id, title: lessons.title },
      /** Whether the mentor has a page that everyone sees. Without one they can't confirm. */
      shown: sql<boolean>`exists (select from ${mentorProfiles} join ${members} on ${members.id} = ${mentorProfiles.memberId} where ${mentorProfiles.memberId} = ${mentorshipBookings.mentorId} and ${isShown})`,
    })
    .from(mentorshipBookings)
    .innerJoin(mentor, eq(mentor.id, mentorshipBookings.mentorId))
    .innerJoin(student, eq(student.id, mentorshipBookings.studentId))
    .leftJoin(studentProfiles, eq(studentProfiles.memberId, mentorshipBookings.studentId))
    .leftJoin(mentorshipReviews, eq(mentorshipReviews.bookingId, mentorshipBookings.id))
    .leftJoin(mentorSessionTypes, eq(mentorSessionTypes.id, mentorshipBookings.typeId))
    .leftJoin(courses, and(eq(courses.id, mentorshipBookings.courseId), isPublished))
    .leftJoin(lessons, and(eq(lessons.id, mentorshipBookings.lessonId), hasWords, isNotNull(courses.id)))
    .where(which)
    .orderBy(...order, asc(mentorshipBookings.id))
    .limit(shown * sessionsPerStep);
  // Only what can still take place has a link. Who the student is, is for the mentor, and not after one that came to nothing.
  const seesStudent = (status: (typeof bookingStates)[number]) => side === "mentor" && status !== "declined" && status !== "cancelled";
  return { sessions: sessions.map(({ about, ...session }) => ({ ...session, about: seesStudent(session.status) ? about : null, pickedBy: pickedBy({ mentorId: session.mentor.id, movedBy: session.movedBy }), link: session.status === "confirmed" ? session.link : "" })), total, steps: shown };
}

const aheadAt = (now: Date) => and(holdsTime(now), gt(mentorshipBookings.endsAt, now))!;
type Steps = { ahead?: number; past?: number };
/** Both lists: what is ahead, the next first, and what is over or was called off, the latest first. */
async function both(mine: SQL, side: Side, { ahead = 1, past = 1 }: Steps, now: Date) {
  const isAhead = aheadAt(now);
  const [first, second] = await Promise.all([
    // A request waits for an answer, so it comes before what is settled.
    listed(and(mine, isAhead), [asc(sql`${mentorshipBookings.status} = 'confirmed'`), asc(mentorshipBookings.startsAt)], ahead, side),
    listed(and(mine, not(isAhead)), [desc(mentorshipBookings.startsAt)], past, side),
  ]);
  return { ahead: first, past: second };
}

/** The sessions a member asked for. */
export const studentSessions = (member: Member, steps: Steps = {}, now = new Date()) => both(eq(mentorshipBookings.studentId, member.id), "student", steps, now);
/** Of those only what is ahead, by when it starts, also what still waits for an answer. */
export const nextSessions = async (member: Member, now = new Date()) => (await listed(and(eq(mentorshipBookings.studentId, member.id), aheadAt(now)), [asc(mentorshipBookings.startsAt)], 1, "student")).sessions;
/** The sessions others asked them for. Also for someone who isn't a mentor any more: they can still decline and cancel. */
export const mentorSessions = (member: Member, steps: Steps = {}, now = new Date()) => both(eq(mentorshipBookings.mentorId, member.id), "mentor", steps, now);
export type Booked = Awaited<ReturnType<typeof listed>>["sessions"][number];

/** Whether anyone ever asked them for a session. */
export const wasAsked = async (member: Member) => (await db().select({ id: mentorshipBookings.id }).from(mentorshipBookings).where(eq(mentorshipBookings.mentorId, member.id)).limit(1)).length > 0;

/** What a mentor needs to answer. Undefined without a page. `confirms`: whether they can confirm now. */
export async function answering(member: Member) {
  const [page] = await db().select({ timeZone: mentorProfiles.timeZone, link: mentorProfiles.meetingUrl, open: mentorProfiles.open, suspendedAt: mentorProfiles.suspendedAt }).from(mentorProfiles).where(eq(mentorProfiles.memberId, member.id));
  if (!page) return undefined;
  const { suspendedAt, ...rest } = page;
  return { ...rest, suspended: suspendedAt !== null, confirms: isMentor(member) && suspendedAt === null };
}

const waits = (now: Date) => and(eq(mentorshipBookings.status, "pending"), gt(mentorshipBookings.startsAt, now));
/** How many requests wait for their answer as a mentor. */
export const waitingRequests = (member: Member, now = new Date()) =>
  db().$count(mentorshipBookings, and(eq(mentorshipBookings.mentorId, member.id), waits(now), or(isNull(mentorshipBookings.movedBy), ne(mentorshipBookings.movedBy, member.id))));
/** How many sessions their mentors moved, and wait for them to say yes. */
export const waitingMoves = (member: Member, now = new Date()) => db().$count(mentorshipBookings, and(eq(mentorshipBookings.studentId, member.id), waits(now), eq(mentorshipBookings.movedBy, mentorshipBookings.mentorId)));
