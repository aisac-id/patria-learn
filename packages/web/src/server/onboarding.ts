/** The first visit of a member: their time zone, and what they want to learn about. All of it may be skipped. */
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { limits } from "../limits";
import { knownZone } from "../time-zone";
import { db } from "./db";
import { memberInterests, members, topics } from "./db/schema";
import type { Member } from "./permissions";

/** Whether signing in still has to lead to `/onboarding`. */
export async function isNewHere(member: Member) {
  const [found] = await db().select({ at: members.onboardedAt }).from(members).where(eq(members.id, member.id));
  return found?.at === null;
}

const first = z.object({
  timeZone: z
    .string()
    .transform((typed, context) => {
      const zone = knownZone(typed);
      if (!zone) context.addIssue({ code: "custom", message: "Not a time zone" });
      return zone ?? "";
    })
    .optional(),
  topics: z
    .array(z.int().positive())
    .transform((ids) => [...new Set(ids)])
    .pipe(z.array(z.number()).max(limits.interests))
    .optional(),
});
export type FirstInput = z.input<typeof first>;

/** Keeps what they gave, and never asks again. Without anything in it they skipped it, and nothing they gave before is lost. */
export async function onboard(member: Member, input: unknown): Promise<{ ok: true } | { ok: false; why: "invalid" }> {
  const { success, data } = first.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const { timeZone, topics: picked } = data;
  return db().transaction(async (tx) => {
    // Two answers at once go one after the other.
    await tx.select({ id: members.id }).from(members).where(eq(members.id, member.id)).for("no key update");
    if (picked?.length && (await tx.$count(topics, and(inArray(topics.id, picked), eq(topics.hidden, false)))) !== picked.length) return { ok: false, why: "invalid" };
    await tx.update(members).set({ onboardedAt: sql`coalesce(${members.onboardedAt}, now())`, ...(timeZone && { timeZone }) }).where(eq(members.id, member.id));
    if (picked) await tx.delete(memberInterests).where(eq(memberInterests.memberId, member.id));
    if (picked?.length) await tx.insert(memberInterests).values(picked.map((topicId) => ({ memberId: member.id, topicId })));
    return { ok: true };
  });
}
