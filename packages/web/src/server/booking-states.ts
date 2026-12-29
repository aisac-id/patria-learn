/**
 * What becomes of a session after someone asked for it, and the lists of its two people. For everyone else, an admin
 * too, it doesn't exist. The states and who may bring a session there: docs/decisions/019-mentorship-booking.md
 */
import { aliasedTable, and, asc, desc, eq, gt, not, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { canBecome } from "../booking-state";
import { limits } from "../limits";
import { cleanText } from "../text";
import { webAddress } from "../web-address";
import { holdsTime } from "./availability";
import { tellOther } from "./booking-mail";
import { isPublished } from "./courses";
import { db } from "./db";
import { courses, members, mentorProfiles, mentorSessionTypes, mentorshipBookings } from "./db/schema";
import { hasMentorPage, isShown } from "./mentors";
import { isMentor, NotAllowed, type Member } from "./permissions";
import { saving } from "./writing";

const words = (least: number) => z.string().transform(cleanText).pipe(z.string().min(least).max(limits.sessionNote));
const change = z.discriminatedUnion("to", [
  saving.extend({ to: z.literal("confirmed"), link: z.string().transform(webAddress).pipe(z.string().max(limits.link)), note: words(0) }),
  saving.extend({ to: z.literal("declined"), note: words(0) }),
  saving.extend({ to: z.literal("cancelled"), reason: words(1) }),
  saving.extend({ to: z.literal("completed") }),
]);
type Change = z.output<typeof change>;
export type BookingChange = z.input<typeof change>;

/** What a change writes. */
function written(change: Change, member: Member) {
  if (change.to === "confirmed") return { meetingUrl: change.link, mentorNote: change.note };
  if (change.to === "declined") return { mentorNote: change.note };
  return change.to === "cancelled" ? { cancelReason: change.reason, cancelledBy: member.id } : {};
}

/**
 * Confirms, declines, cancels or completes a session. Only its mentor and its student find it, and a student can only
 * cancel. "changed": it isn't as the page showed it any more, or it can't be brought there now.
 */
export async function changeBooking(member: Member, id: number, input: unknown): Promise<{ ok: true } | { ok: false; why: "gone" | "invalid" | "changed" }> {
  const { success, data } = change.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  let isNew = false;
  const result = await db().transaction(async (tx): Promise<{ ok: true } | { ok: false; why: "gone" | "changed" }> => {
    const [found] = await tx.select().from(mentorshipBookings).where(eq(mentorshipBookings.id, id)).for("update");
    const isMentorOf = found?.mentorId === member.id;
    if (!found || (!isMentorOf && found.studentId !== member.id)) return { ok: false, why: "gone" };
    if (!isMentorOf && data.to !== "cancelled") throw new NotAllowed();
    // Changed before, and only the answer got lost.
    if (found.lastSave === data.save) return { ok: true };
    const now = new Date();
    if (found.revision !== data.revision || !canBecome(data.to, found, now)) return { ok: false, why: "changed" };
    // It shows the student the link to the call.
    if (data.to === "confirmed" && !(await hasMentorPage(member.id, tx))) throw new NotAllowed();
    await tx
      .update(mentorshipBookings)
      .set({ ...written(data, member), status: data.to, revision: data.revision + 1, lastSave: data.save, updatedAt: now })
      .where(eq(mentorshipBookings.id, id));
    isNew = true;
    return { ok: true };
  });
  // Both were there when it is completed.
  if (isNew && data.to !== "completed") tellOther(member, id, data.to);
  return result;
}

export const sessionsPerStep = 20;
const [mentor, student] = [aliasedTable(members, "mentor"), aliasedTable(members, "student")];

/** One of a member's lists: its first steps, and how many there are altogether. */
async function listed(which: SQL | undefined, order: SQL[], steps: number) {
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
      cancelledBy: mentorshipBookings.cancelledBy,
      mentor: { id: mentor.id, name: mentor.name },
      student: { id: student.id, name: student.name },
      /** Only while everyone can read it: after that its name may say something new. */
      course: courses.title,
      /** Whether the mentor has a page that everyone sees. Without one they can't confirm. */
      shown: sql<boolean>`exists (select from ${mentorProfiles} join ${members} on ${members.id} = ${mentorProfiles.memberId} where ${mentorProfiles.memberId} = ${mentorshipBookings.mentorId} and ${isShown})`,
    })
    .from(mentorshipBookings)
    .innerJoin(mentor, eq(mentor.id, mentorshipBookings.mentorId))
    .innerJoin(student, eq(student.id, mentorshipBookings.studentId))
    .leftJoin(mentorSessionTypes, eq(mentorSessionTypes.id, mentorshipBookings.typeId))
    .leftJoin(courses, and(eq(courses.id, mentorshipBookings.courseId), isPublished))
    .where(which)
    .orderBy(...order, asc(mentorshipBookings.id))
    .limit(shown * sessionsPerStep);
  // Only what can still take place has a link.
  return { sessions: sessions.map((session) => ({ ...session, link: session.status === "confirmed" ? session.link : "" })), total, steps: shown };
}

type Steps = { ahead?: number; past?: number };
/** Both lists: what is ahead, the next first, and what is over or was called off, the latest first. */
async function both(mine: SQL, { ahead = 1, past = 1 }: Steps, now: Date) {
  const isAhead = and(holdsTime(now), gt(mentorshipBookings.endsAt, now))!;
  const [first, second] = await Promise.all([
    // A request waits for an answer, so it comes before what is settled.
    listed(and(mine, isAhead), [asc(sql`${mentorshipBookings.status} = 'confirmed'`), asc(mentorshipBookings.startsAt)], ahead),
    listed(and(mine, not(isAhead)), [desc(mentorshipBookings.startsAt)], past),
  ]);
  return { ahead: first, past: second };
}

/** The sessions a member asked for. */
export const studentSessions = (member: Member, steps: Steps = {}, now = new Date()) => both(eq(mentorshipBookings.studentId, member.id), steps, now);
/** The sessions others asked them for. Also for someone who isn't a mentor any more: they can still decline and cancel. */
export const mentorSessions = (member: Member, steps: Steps = {}, now = new Date()) => both(eq(mentorshipBookings.mentorId, member.id), steps, now);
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

/** How many requests wait for their answer. */
export const waitingRequests = (member: Member, now = new Date()) => db().$count(mentorshipBookings, and(eq(mentorshipBookings.mentorId, member.id), eq(mentorshipBookings.status, "pending"), gt(mentorshipBookings.startsAt, now)));
