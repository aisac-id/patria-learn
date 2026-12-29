/**
 * What students say about their sessions. Everyone reads it on the mentor's page, with the name of who wrote it, until
 * an admin hides it. docs/decisions/019-mentorship-booking.md
 */
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { limits } from "../limits";
import { reviewTags } from "../review-tags";
import { cleanText } from "../text";
import { sideOf } from "./booking-states";
import { db } from "./db";
import { members, mentorshipBookings, mentorshipReviews } from "./db/schema";
import { NotAllowed, type Member } from "./permissions";

const review = z
  .object({
    comment: z.string().transform(cleanText).pipe(z.string().max(limits.review)),
    // In the order of the list, whatever was clicked first.
    tags: z.array(z.enum(reviewTags)).max(reviewTags.length).transform((picked) => reviewTags.filter((tag) => picked.includes(tag))),
  })
  .refine(({ comment, tags }) => comment !== "" || tags.length > 0);
export type ReviewInput = z.input<typeof review>;

/**
 * Keeps what a student says about a session of theirs that took place. "changed": it isn't completed, or they said
 * something about it before. The same again, such as after an answer that got lost, is fine.
 */
export async function writeReview(member: Member, bookingId: number, input: unknown): Promise<{ ok: true } | { ok: false; why: "gone" | "invalid" | "changed" }> {
  const { success, data } = review.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  return db().transaction(async (tx) => {
    // The second of two at once waits here, and then finds the first.
    const [found] = await tx.select().from(mentorshipBookings).where(eq(mentorshipBookings.id, bookingId)).for("update");
    const by = found && sideOf(member, found);
    if (!by) return { ok: false, why: "gone" };
    if (by === "mentor") throw new NotAllowed();
    if (found.status !== "completed") return { ok: false, why: "changed" };
    const [before] = await tx.select().from(mentorshipReviews).where(eq(mentorshipReviews.bookingId, bookingId));
    if (before) return before.comment === data.comment && before.tags.join() === data.tags.join() ? { ok: true } : { ok: false, why: "changed" };
    await tx.insert(mentorshipReviews).values({ bookingId, mentorId: found.mentorId, studentId: member.id, ...data });
    return { ok: true };
  });
}

export const reviewsPerStep = 6;

/** What everyone reads about a mentor: how many sessions took place, and what students said, the newest first. The caller has found the mentor's page: a suspended one shows none of this. */
export async function reviewsOf(mentorId: string, steps = 1) {
  const which = and(eq(mentorshipReviews.mentorId, mentorId), isNull(mentorshipReviews.hiddenAt));
  const [completed, total] = await Promise.all([db().$count(mentorshipBookings, and(eq(mentorshipBookings.mentorId, mentorId), eq(mentorshipBookings.status, "completed"))), db().$count(mentorshipReviews, which)]);
  const shown = Math.min(Math.max(1, Number.isInteger(steps) ? steps : 1), Math.max(1, Math.ceil(total / reviewsPerStep)));
  const reviews = total
    ? await db()
        .select({ id: mentorshipReviews.id, name: members.name, comment: mentorshipReviews.comment, tags: mentorshipReviews.tags, at: mentorshipReviews.createdAt })
        .from(mentorshipReviews)
        .innerJoin(members, eq(members.id, mentorshipReviews.studentId))
        .where(which)
        .orderBy(desc(mentorshipReviews.createdAt), desc(mentorshipReviews.id))
        .limit(shown * reviewsPerStep)
    : [];
  return { completed, reviews, total, steps: shown };
}
