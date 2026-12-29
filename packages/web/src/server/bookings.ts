/**
 * Booking a session with a mentor. A booking is only for its two people: for everyone else, an admin too, it doesn't
 * exist. The rules: docs/decisions/019-mentorship-booking.md
 */
import { and, asc, count, eq, gt, inArray, lt, or } from "drizzle-orm";
import { z } from "zod";
import { authorFrom } from "../address";
import { limits } from "../limits";
import { cleanText } from "../text";
import { freeTimes, holdsTime, settings } from "./availability";
import { tellOther } from "./booking-mail";
import { hasLesson, isPublished } from "./courses";
import { db } from "./db";
import { courses, members, mentorProfiles, mentorSessionTypes, mentorshipBookings } from "./db/schema";
import { isShown } from "./mentors";
import { pausedUntil } from "./missed";
import { NotAllowed, type Member } from "./permissions";
import { lengthOf } from "./session-types";

/**
 * Why nothing was booked. `gone`: there is no such mentor, for this member. `slot-taken`: the mentor can't then, and we
 * never say why. `type-gone`: they don't offer that any more. `own-session`: the student has another session at that time.
 * `paused`: they missed too many lately.
 */
export type BookingRefusal = "invalid" | "self-booking" | "gone" | "closed" | "slot-taken" | "type-gone" | "own-session" | "too-many" | "paused";

export const moment = z.iso.datetime({ offset: true }).transform((text) => new Date(text));
const id = z.int().positive().max(2_147_483_647).nullable().default(null);
const request = z.object({
  mentor: z.string().transform(authorFrom).pipe(z.string()),
  /** The time as the page showed it, both ends: the mentor may have changed how long a session is since. */
  startsAt: moment,
  endsAt: moment,
  purpose: z.string().transform(cleanText).pipe(z.string().min(1).max(limits.purpose)),
  /** A published course of this mentor. */
  course: id,
  /** A lesson of that course, which readers see. */
  lesson: id,
  /** One of the things this mentor offers. Null for a session of their usual length. */
  type: id,
}).refine(({ course, lesson }) => lesson === null || course !== null);

/** Postgres refused it, because another booking of this mentor holds a part of that time. */
export const overlaps = (error: unknown) => (error as { cause?: { code?: unknown } } | undefined)?.cause?.code === "23P01";

/**
 * Asks a mentor for one of their free times, and holds it from then on. The same request again, such as after an answer
 * that got lost, books nothing new and is fine.
 */
export async function createBooking(student: Member, input: unknown): Promise<{ ok: true; id: number } | { ok: false; why: BookingRefusal }> {
  const { success, data } = request.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const { mentor: mentorId, course: courseId, lesson: lessonId, type: typeId, startsAt, endsAt, purpose } = data;
  if (mentorId === student.id) return { ok: false, why: "self-booking" };
  let isNew = false;
  try {
    const result = await db().transaction(async (tx): Promise<{ ok: true; id: number } | { ok: false; why: BookingRefusal }> => {
      // First what belongs to the student. A lock on the mentor alone wouldn't stop two bookings with two mentors.
      const [here] = await tx.select({ id: members.id }).from(members).where(eq(members.id, student.id)).for("no key update");
      if (!here) throw new NotAllowed();
      const now = new Date();
      const mine = eq(mentorshipBookings.studentId, student.id);
      const [other] = await tx
        .select({ id: mentorshipBookings.id, mentorId: mentorshipBookings.mentorId, startsAt: mentorshipBookings.startsAt, endsAt: mentorshipBookings.endsAt, purpose: mentorshipBookings.purpose, courseId: mentorshipBookings.courseId, lessonId: mentorshipBookings.lessonId, typeId: mentorshipBookings.typeId })
        .from(mentorshipBookings)
        .where(and(mine, holdsTime(now), lt(mentorshipBookings.startsAt, endsAt), gt(mentorshipBookings.endsAt, startsAt)));
      if (other) {
        const same = other.mentorId === mentorId && +other.startsAt === +startsAt && +other.endsAt === +endsAt && other.purpose === purpose && other.courseId === courseId && other.lessonId === lessonId && other.typeId === typeId;
        return same ? { ok: true, id: other.id } : { ok: false, why: "own-session" };
      }
      if (await pausedUntil(tx, student.id, now)) return { ok: false, why: "paused" };
      if ((await ahead(tx, student, now)) >= limits.bookingsAhead) return { ok: false, why: "too-many" };

      // Then what belongs to the mentor. Whoever comes second waits here, and then finds the time taken.
      const [mentor] = await tx
        .select({ ...settings, id: mentorProfiles.memberId, open: mentorProfiles.open })
        .from(mentorProfiles)
        .innerJoin(members, eq(members.id, mentorProfiles.memberId))
        .where(and(isShown, eq(mentorProfiles.memberId, mentorId)))
        .for("update", { of: mentorProfiles });
      if (!mentor) return { ok: false, why: "gone" };
      if (!mentor.open) return { ok: false, why: "closed" };
      const minutes = typeId === null ? mentor.sessionMinutes : await lengthOf(tx, mentorId, typeId);
      if (minutes === undefined) return { ok: false, why: "type-gone" };
      const free = await freeTimes(tx, mentor, { from: startsAt, to: endsAt, now, minutes });
      if (!free.some((slot) => +slot.startsAt === +startsAt && +slot.endsAt === +endsAt)) return { ok: false, why: "slot-taken" };
      if (courseId !== null && !(await tx.$count(courses, and(isPublished, eq(courses.id, courseId), eq(courses.authorId, mentorId), lessonId === null ? undefined : hasLesson(lessonId))))) return { ok: false, why: "invalid" };

      const [made] = await tx.insert(mentorshipBookings).values({ mentorId, studentId: student.id, courseId, lessonId, typeId, startsAt, endsAt, purpose }).returning({ id: mentorshipBookings.id });
      isNew = true;
      return { ok: true, id: made!.id };
    });
    if (result.ok && isNew) tellOther(student, result.id, "asked");
    return result;
  } catch (error) {
    if (overlaps(error)) return { ok: false, why: "slot-taken" };
    throw error;
  }
}

/** How many sessions a student has ahead, whoever the mentors are. */
async function ahead(from: Pick<ReturnType<typeof db>, "select">, student: Member, now: Date) {
  const [found] = await from
    .select({ total: count() })
    .from(mentorshipBookings)
    .where(and(eq(mentorshipBookings.studentId, student.id), inArray(mentorshipBookings.status, ["pending", "confirmed"]), gt(mentorshipBookings.startsAt, now)));
  return found!.total;
}

/**
 * What a member needs to ask this mentor for a session: what the mentor wants them to know, the courses it can be about,
 * the sessions they already have together, and whether they can ask for another. Undefined without a page.
 */
export async function askingFor(student: Member, mentorId: string, now = new Date()) {
  const [mentor] = await db()
    .select({ note: mentorProfiles.bookingNote })
    .from(mentorProfiles)
    .innerJoin(members, eq(members.id, mentorProfiles.memberId))
    .where(and(isShown, eq(mentorProfiles.memberId, mentorId)));
  if (!mentor) return undefined;
  const [about, sessions, total, paused] = await Promise.all([
    db().select({ id: courses.id, title: courses.title }).from(courses).where(and(isPublished, eq(courses.authorId, mentorId))).orderBy(asc(courses.title), asc(courses.id)),
    db()
      .select({ id: mentorshipBookings.id, startsAt: mentorshipBookings.startsAt, endsAt: mentorshipBookings.endsAt, purpose: mentorshipBookings.purpose, kind: mentorSessionTypes.title, status: mentorshipBookings.status, link: mentorshipBookings.meetingUrl, movedBy: mentorshipBookings.movedBy })
      .from(mentorshipBookings)
      .leftJoin(mentorSessionTypes, eq(mentorSessionTypes.id, mentorshipBookings.typeId))
      .where(and(eq(mentorshipBookings.studentId, student.id), eq(mentorshipBookings.mentorId, mentorId), holdsTime(now), gt(mentorshipBookings.endsAt, now)))
      .orderBy(asc(mentorshipBookings.startsAt)),
    ahead(db(), student, now),
    pausedUntil(db(), student.id, now),
  ]);
  return {
    note: mentor.note,
    courses: about,
    // The link is only for a session that will take place.
    sessions: sessions.map(({ status, link, movedBy, ...session }) => ({ ...session, confirmed: status === "confirmed", /** The mentor moved it, and the student says yes or no. */ asksYou: status === "pending" && movedBy === mentorId, link: status === "confirmed" ? link : "" })),
    full: total >= limits.bookingsAhead,
    /** Until when they can't ask for a session, because they missed too many. */
    pausedUntil: paused,
  };
}
export type Asking = NonNullable<Awaited<ReturnType<typeof askingFor>>>;

/** A confirmed session for the calendar of one of its two people. Undefined for anyone else, and in any other state. */
export async function sessionForCalendar(member: Member, id: number) {
  const [found] = await db()
    .select({
      id: mentorshipBookings.id,
      mentorId: mentorshipBookings.mentorId,
      studentId: mentorshipBookings.studentId,
      startsAt: mentorshipBookings.startsAt,
      endsAt: mentorshipBookings.endsAt,
      purpose: mentorshipBookings.purpose,
      kind: mentorSessionTypes.title,
      link: mentorshipBookings.meetingUrl,
      revision: mentorshipBookings.revision,
      changedAt: mentorshipBookings.updatedAt,
    })
    .from(mentorshipBookings)
    .leftJoin(mentorSessionTypes, eq(mentorSessionTypes.id, mentorshipBookings.typeId))
    .where(and(eq(mentorshipBookings.id, id), eq(mentorshipBookings.status, "confirmed"), or(eq(mentorshipBookings.mentorId, member.id), eq(mentorshipBookings.studentId, member.id))));
  if (!found) return undefined;
  const { mentorId, studentId, ...session } = found;
  const names = new Map((await db().select({ id: members.id, name: members.name }).from(members).where(inArray(members.id, [mentorId, studentId]))).map(({ id, name }) => [id, name]));
  return { ...session, mentor: names.get(mentorId)!, student: names.get(studentId)! };
}
