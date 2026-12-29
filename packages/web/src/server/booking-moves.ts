/**
 * Moving a session to another free time of its mentor. It stays the same session: what it is about, its course and its
 * place in the calendar. The old time is free at once, and whoever didn't pick the new one says yes to it. The rules:
 * docs/decisions/019-mentorship-booking.md
 */
import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { canBecome } from "../booking-state";
import { limits } from "../limits";
import { webAddress } from "../web-address";
import { freeTimes, holdsTime, settings } from "./availability";
import { tellOther } from "./booking-mail";
import { pickedBy, sideOf } from "./booking-states";
import { moment, overlaps } from "./bookings";
import { db } from "./db";
import { members, mentorProfiles, mentorSessionTypes, mentorshipBookings } from "./db/schema";
import { isShown } from "./mentors";
import type { Member } from "./permissions";
import type { Slot } from "./slots";
import { saving } from "./writing";

type From = Pick<ReturnType<typeof db>, "select">;

const move = saving.extend({
  startsAt: moment,
  /** From the mentor only, because the student sees it as soon as they agree. */
  link: z.string().transform(webAddress).pipe(z.string().max(limits.link)).optional(),
});

/** The other sessions of this student that hold their time. Nobody can be in two calls at once. */
const othersOf = (from: From, student: string, booking: number, now: Date) =>
  from
    .select({ startsAt: mentorshipBookings.startsAt, endsAt: mentorshipBookings.endsAt })
    .from(mentorshipBookings)
    .where(and(eq(mentorshipBookings.studentId, student), ne(mentorshipBookings.id, booking), holdsTime(now), gt(mentorshipBookings.endsAt, now)));

/** Whether one of them lies over this time. */
const clash = (others: Slot[], { startsAt, endsAt }: Slot) => others.some((other) => other.startsAt < endsAt && other.endsAt > startsAt);

const mentorOf = (from: From, id: string) =>
  from
    .select({ ...settings, id: mentorProfiles.memberId, link: mentorProfiles.meetingUrl })
    .from(mentorProfiles)
    .innerJoin(members, eq(members.id, mentorProfiles.memberId))
    .where(and(isShown, eq(mentorProfiles.memberId, id)));

/**
 * Moves a session. "slot-taken": the mentor can't then, or the student can't, and we don't say which. "closed": nobody
 * sees the mentor's page now, so nothing new can be agreed on. "changed": as for every other change of a session.
 */
export async function moveBooking(member: Member, id: number, input: unknown): Promise<{ ok: true } | { ok: false; why: "gone" | "invalid" | "changed" | "closed" | "slot-taken" }> {
  const { success, data } = move.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const [seen] = await db().select({ mentorId: mentorshipBookings.mentorId, studentId: mentorshipBookings.studentId }).from(mentorshipBookings).where(eq(mentorshipBookings.id, id));
  const by = seen && sideOf(member, seen);
  if (!by) return { ok: false, why: "gone" };
  const { startsAt, link } = data;
  if (by === "mentor" && link === undefined) return { ok: false, why: "invalid" };
  let isNew = false;
  try {
    const result = await db().transaction(async (tx): Promise<Awaited<ReturnType<typeof moveBooking>>> => {
      // In the order of a new booking, or two people could wait for each other: the student, the mentor, the session.
      await tx.select({ id: members.id }).from(members).where(eq(members.id, seen.studentId)).for("no key update");
      const [mentor] = await mentorOf(tx, seen.mentorId).for("update", { of: mentorProfiles });
      const [found] = await tx.select().from(mentorshipBookings).where(eq(mentorshipBookings.id, id)).for("update");
      if (!found) return { ok: false, why: "gone" };
      // Moved before, and only the answer got lost.
      if (found.lastSave === data.save) return { ok: true };
      const now = new Date();
      if (found.revision !== data.revision || !canBecome("moved", { ...found, pickedBy: pickedBy(found) }, by, now)) return { ok: false, why: "changed" };
      if (!mentor) return { ok: false, why: "closed" };
      const long = +found.endsAt - +found.startsAt;
      const endsAt = new Date(+startsAt + long);
      const others = await othersOf(tx, found.studentId, id, now);
      const free = await freeTimes(tx, mentor, { from: startsAt, to: endsAt, now, minutes: long / 60_000, moving: id });
      if (clash(others, { startsAt, endsAt }) || +startsAt === +found.startsAt || !free.some((slot) => +slot.startsAt === +startsAt)) return { ok: false, why: "slot-taken" };
      await tx
        .update(mentorshipBookings)
        .set({ startsAt, endsAt, status: "pending", movedBy: member.id, movedFrom: found.startsAt, moves: found.moves + 1, remindedDayAt: null, remindedHourAt: null, ...(by === "mentor" && { meetingUrl: link }), revision: data.revision + 1, lastSave: data.save, updatedAt: now })
        .where(eq(mentorshipBookings.id, id));
      isNew = true;
      return { ok: true };
    });
    if (isNew) tellOther(member, id, "moved");
    return result;
  } catch (error) {
    if (overlaps(error)) return { ok: false, why: "slot-taken" };
    throw error;
  }
}

/**
 * What a page needs to move a session: how it is now, and when else it could start, as moments in order. Without
 * `starts` it can't be moved now. Undefined for everyone but its two people.
 */
export async function sessionToMove(member: Member, id: number, now = new Date()) {
  const [found] = await db().select().from(mentorshipBookings).where(eq(mentorshipBookings.id, id));
  const by = found && sideOf(member, found);
  if (!by) return undefined;
  const [[mentor], people, [type]] = await Promise.all([
    mentorOf(db(), found.mentorId),
    db().select({ id: members.id, name: members.name }).from(members).where(inArray(members.id, [found.mentorId, found.studentId])),
    db().select({ title: mentorSessionTypes.title }).from(mentorSessionTypes).where(eq(mentorSessionTypes.id, found.typeId ?? 0)),
  ]);
  const name = (who: string) => people.find((one) => one.id === who)!.name;
  const { revision, startsAt, endsAt, purpose, status, moves } = found;
  const session = { id, revision, startsAt, endsAt, purpose, confirmed: status === "confirmed", kind: type?.title ?? null, mentor: name(found.mentorId), student: name(found.studentId), left: limits.sessionMoves - moves };
  const may = canBecome("moved", { ...found, pickedBy: pickedBy(found) }, by, now);
  if (!mentor || !may) return { by, session, closed: may && !mentor };
  const [free, others] = await Promise.all([freeTimes(db(), mentor, { now, minutes: (+endsAt - +startsAt) / 60_000, moving: id }), othersOf(db(), found.studentId, id, now)]);
  const starts = free.filter((slot) => +slot.startsAt !== +startsAt && !clash(others, slot)).map((slot) => +slot.startsAt);
  return { by, session, closed: false, starts, timeZone: mentor.timeZone, link: by === "mentor" ? found.meetingUrl || mentor.link : undefined };
}
export type ToMove = NonNullable<Awaited<ReturnType<typeof sessionToMove>>>;
