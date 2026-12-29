/**
 * Students who didn't come to their sessions. Who missed too many lately can't ask for new ones for a while, so mentors
 * don't wait for nothing. docs/decisions/019-mentorship-booking.md
 */
import { and, count, desc, eq, gt, gte, isNotNull, isNull, max, or, type SQL } from "drizzle-orm";
import { limits } from "../limits";
import type { db } from "./db";
import { members, mentorshipBookings } from "./db/schema";

const day = 86_400_000;

/** Who can't ask for new sessions now, whose pause ends last first. `missed`: how many it goes by. */
export async function onPause(from: Pick<ReturnType<typeof db>, "select">, now: Date, who?: SQL) {
  const last = max(mentorshipBookings.missedAt);
  const found = await from
    .select({ id: members.id, name: members.name, missed: count(), last })
    .from(mentorshipBookings)
    .innerJoin(members, eq(members.id, mentorshipBookings.studentId))
    .where(
      and(
        who,
        eq(mentorshipBookings.status, "confirmed"),
        isNotNull(mentorshipBookings.missedAt),
        gt(mentorshipBookings.startsAt, new Date(+now - limits.missedWithinDays * day)),
        or(isNull(members.missedForgivenAt), gt(mentorshipBookings.missedAt, members.missedForgivenAt)),
      ),
    )
    .groupBy(members.id)
    .having(and(gte(count(), limits.missedSessions), gt(last, new Date(+now - limits.missedPauseDays * day))))
    .orderBy(desc(last), members.id);
  return found.map(({ last, ...student }) => ({ ...student, until: new Date(+last! + limits.missedPauseDays * day) }));
}

/** When this member can ask for sessions again. Undefined when they can now. */
export const pausedUntil = async (from: Pick<ReturnType<typeof db>, "select">, memberId: string, now: Date) => (await onPause(from, now, eq(members.id, memberId)))[0]?.until;
