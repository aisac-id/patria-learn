/** The mentors a member saved. Everyone reads and changes only their own, and a mentor never learns who saved them. */
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { limits } from "../limits";
import { db } from "./db";
import { members, mentorProfiles, savedMentors } from "./db/schema";
import { cardsOf, isShown } from "./mentors";
import type { Member } from "./permissions";

const mine = (member: Pick<Member, "id">, mentorId: string) => and(eq(savedMentors.memberId, member.id), eq(savedMentors.mentorId, mentorId));
/** Left out: as it is, and at first no mail. */
const wish = z.object({ tellMe: z.boolean().optional() }).optional();

/**
 * Saves a mentor whose page everyone sees, with or without a mail once there are free times. Again is fine, and keeps the
 * first day. Anyone else is "gone", also the member themselves.
 */
export async function saveMentor(member: Member, mentorId: string, input?: unknown): Promise<{ ok: true } | { ok: false; why: "gone" | "invalid" | "too-many" }> {
  const { success, data } = wish.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  if (mentorId === member.id) return { ok: false, why: "gone" };
  return db().transaction(async (tx) => {
    // One after the other, so two at once don't go over the limit.
    await tx.select({ id: members.id }).from(members).where(eq(members.id, member.id)).for("no key update");
    const [mentor] = await tx
      .select({ id: members.id })
      .from(mentorProfiles)
      .innerJoin(members, eq(members.id, mentorProfiles.memberId))
      .where(and(isShown, eq(members.id, mentorId)));
    if (!mentor) return { ok: false, why: "gone" };
    const before = await tx.select({ mentorId: savedMentors.mentorId }).from(savedMentors).where(eq(savedMentors.memberId, member.id));
    if (before.length >= limits.savedMentors && before.every((one) => one.mentorId !== mentorId)) return { ok: false, why: "too-many" };
    const { tellMe } = data ?? {};
    const row = tx.insert(savedMentors).values({ memberId: member.id, mentorId, tellMe });
    const target = [savedMentors.memberId, savedMentors.mentorId];
    await (tellMe === undefined ? row.onConflictDoNothing({ target }) : row.onConflictDoUpdate({ target, set: { tellMe } }));
    return { ok: true };
  });
}

/** Forgets that they were saved, also when nobody sees their page any more. Fine when they weren't. */
export async function unsaveMentor(member: Member, mentorId: string): Promise<{ ok: true }> {
  await db().delete(savedMentors).where(mine(member, mentorId));
  return { ok: true };
}

/** Whether they saved this mentor, and wait for a mail. */
export async function savedMentor(member: Member, mentorId: string) {
  const [found] = await db().select({ tellMe: savedMentors.tellMe }).from(savedMentors).where(mine(member, mentorId));
  return { saved: found !== undefined, tellMe: found?.tellMe ?? false };
}

/** Everyone they saved whose page is shown: who is open first, and of those whom they saved last. There are at most `limits.savedMentors`. */
export async function savedMentorsOf(member: Member) {
  const rows = await db()
    .select({ id: members.id, name: members.name, headline: mentorProfiles.headline, open: mentorProfiles.open })
    .from(savedMentors)
    .innerJoin(mentorProfiles, eq(mentorProfiles.memberId, savedMentors.mentorId))
    .innerJoin(members, eq(members.id, savedMentors.mentorId))
    .where(and(isShown, eq(savedMentors.memberId, member.id)))
    .orderBy(desc(mentorProfiles.open), desc(savedMentors.createdAt), savedMentors.mentorId);
  return cardsOf(rows);
}
