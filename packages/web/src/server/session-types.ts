/**
 * What a mentor offers, such as "Code review" of 30 minutes. Everyone sees the ones that can be picked, and members what
 * to write or bring for one. Only the mentor changes them.
 */
import { and, asc, eq, notInArray } from "drizzle-orm";
import { z } from "zod";
import { limits, typeLengths } from "../limits";
import { cleanLine, cleanText } from "../text";
import { db } from "./db";
import { members, mentorProfiles, mentorSessionTypes } from "./db/schema";
import { mentorOnly, type Member } from "./permissions";
import { saving, type Refusal } from "./writing";

const shown = { id: mentorSessionTypes.id, title: mentorSessionTypes.title, description: mentorSessionTypes.description, minutes: mentorSessionTypes.minutes, intake: mentorSessionTypes.intake };
const inOrder = [asc(mentorSessionTypes.position), asc(mentorSessionTypes.id)];

/** What a student can pick, in the mentor's order. Whether the mentor has a page that everyone sees is for whoever asks. */
export const offeredBy = (mentorId: string) =>
  db()
    .select(shown)
    .from(mentorSessionTypes)
    .where(and(eq(mentorSessionTypes.mentorId, mentorId), eq(mentorSessionTypes.active, true)))
    .orderBy(...inOrder);
export type Offered = Awaited<ReturnType<typeof offeredBy>>[number];

/** How long one of them is. Undefined when this mentor doesn't offer it, or not any more. */
export async function lengthOf(from: Pick<ReturnType<typeof db>, "select">, mentorId: string, id: number) {
  const [found] = await from
    .select({ minutes: mentorSessionTypes.minutes })
    .from(mentorSessionTypes)
    .where(and(eq(mentorSessionTypes.id, id), eq(mentorSessionTypes.mentorId, mentorId), eq(mentorSessionTypes.active, true)));
  return found?.minutes;
}

/** All of a mentor's own, also the ones students don't see. Undefined before they saved their page the first time. */
export async function mySessionTypes(member: Member) {
  mentorOnly(member);
  const [page] = await db().select({ revision: mentorProfiles.revision }).from(mentorProfiles).where(eq(mentorProfiles.memberId, member.id));
  if (!page) return undefined;
  const types = await db()
    .select({ ...shown, active: mentorSessionTypes.active })
    .from(mentorSessionTypes)
    .where(eq(mentorSessionTypes.mentorId, member.id))
    .orderBy(...inOrder);
  return { types, revision: page.revision };
}

const text = z.string().transform(cleanText).pipe(z.string().max(limits.typeText));
const wanted = saving.extend({
  types: z
    .array(
      z.object({
        /** Null for a new one. */
        id: z.int().positive().max(2_147_483_647).nullable(),
        title: z.string().transform(cleanLine).pipe(z.string().min(1).max(limits.typeTitle)),
        description: text,
        minutes: z.literal(typeLengths),
        intake: text,
        active: z.boolean(),
      }),
    )
    .max(limits.sessionTypes)
    .refine((all) => new Set(all.flatMap(({ id }) => id ?? [])).size === all.filter(({ id }) => id !== null).length),
});

/**
 * Saves all of them at once, in this order. One that isn't in it is deleted, and a session it was booked for loses its
 * name. The answer has the number of each, in the same order, so the page knows its new ones from then on. As with their
 * hours, the revision is that of the mentor's page.
 */
export async function saveSessionTypes(member: Member, input: unknown): Promise<{ ok: true; revision: number; ids: number[] } | { ok: false; why: Refusal }> {
  mentorOnly(member);
  const { success, data } = wanted.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const { revision, save, types } = data;
  const mentorId = member.id;
  return db().transaction(async (tx) => {
    // As when they save their page: one after the other.
    await tx.select({ id: members.id }).from(members).where(eq(members.id, mentorId)).for("no key update");
    const [now] = await tx.select({ revision: mentorProfiles.revision, lastSave: mentorProfiles.lastSave }).from(mentorProfiles).where(eq(mentorProfiles.memberId, mentorId));
    if (!now) return { ok: false, why: "gone" };
    const there = (await tx.select({ id: mentorSessionTypes.id }).from(mentorSessionTypes).where(eq(mentorSessionTypes.mentorId, mentorId)).orderBy(...inOrder)).map(({ id }) => id);
    // Saved before, and only the answer got lost.
    if (now.lastSave === save) return { ok: true, revision: revision + 1, ids: there };
    if (now.revision !== revision) return { ok: false, why: "changed" };
    const kept = types.flatMap(({ id }) => id ?? []);
    if (kept.some((id) => !there.includes(id))) return { ok: false, why: "invalid" };

    // First the page: a student who asks for a session holds on to it, and then nothing changes under them.
    await tx.update(mentorProfiles).set({ revision: revision + 1, lastSave: save, updatedAt: new Date() }).where(eq(mentorProfiles.memberId, mentorId));
    await tx.delete(mentorSessionTypes).where(and(eq(mentorSessionTypes.mentorId, mentorId), kept.length ? notInArray(mentorSessionTypes.id, kept) : undefined));
    const ids: number[] = [];
    for (const [position, { id, ...type }] of types.entries()) {
      const values = { ...type, mentorId, position };
      const [row] =
        id === null
          ? await tx.insert(mentorSessionTypes).values(values).returning({ id: mentorSessionTypes.id })
          : await tx.update(mentorSessionTypes).set(values).where(eq(mentorSessionTypes.id, id)).returning({ id: mentorSessionTypes.id });
      ids.push(row!.id);
    }
    return { ok: true, revision: revision + 1, ids };
  });
}
