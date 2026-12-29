/**
 * Work that a student hands in for an assignment: a link, and what they say about it. The author of the course looks at
 * it and answers. Only the two of them see any of it, not even an admin. docs/decisions/022-assignments.md
 */
import { and, asc, count, desc, eq, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { limits } from "../limits";
import { cleanText } from "../text";
import { webAddress } from "../web-address";
import { isPublished } from "./courses";
import { db } from "./db";
import { assignmentSubmissions as work, courseAssignments, courses, members, mentorProfiles } from "./db/schema";
import { mentorOnly, NotAllowed, type Member } from "./permissions";
import { isAnswered } from "./questions";
import { saving } from "./writing";

type No<Why> = { ok: false; why: Why };

const handed = saving.extend({
  link: z.string().max(limits.link).transform((text) => webAddress(text)).pipe(z.string().min(1).max(limits.link)),
  notes: z.string().transform(cleanText).pipe(z.string().max(limits.workNotes)),
});
const said = saving.extend({
  state: z.enum(["reviewed", "needs_revision"]),
  feedback: z.string().transform(cleanText).pipe(z.string().min(1).max(limits.workFeedback)),
});

/**
 * Hands in work for an assignment of a published course, or something else instead of what was there: a member has one
 * for each. Then it waits again. "changed": it isn't what the page showed, such as when the answer came meanwhile.
 */
export async function handIn(member: Member, assignmentId: number, input: unknown): Promise<{ ok: true } | No<"invalid" | "gone" | "closed" | "changed">> {
  const { success, data } = handed.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  return db().transaction(async (tx) => {
    // Two at once from one member wait for each other, so there is never more than one.
    const [here] = await tx.select({ id: members.id }).from(members).where(eq(members.id, member.id)).for("no key update");
    if (!here) throw new NotAllowed();
    const [to] = await tx
      .select({ authorId: courses.authorId, isAnswered })
      .from(courseAssignments)
      .innerJoin(courses, eq(courses.id, courseAssignments.courseId))
      .where(and(isPublished, eq(courseAssignments.id, assignmentId)))
      .for("share", { of: [courseAssignments, courses] });
    if (!to) return { ok: false, why: "gone" };
    if (to.authorId === member.id) throw new NotAllowed();
    const mine = and(eq(work.assignmentId, assignmentId), eq(work.studentId, member.id));
    const [before] = await tx.select({ revision: work.revision, lastSave: work.lastSave }).from(work).where(mine).for("update");
    if (before?.lastSave === data.save) return { ok: true };
    if (!to.isAnswered) return { ok: false, why: "closed" };
    // The first one is number 1, so a page that didn't know of any can't write over it.
    if ((before?.revision ?? 0) !== data.revision) return { ok: false, why: "changed" };
    const values = { link: data.link, notes: data.notes, state: "submitted" as const, revision: data.revision + 1, lastSave: data.save, handedInAt: new Date() };
    if (before) await tx.update(work).set(values).where(mine);
    else await tx.insert(work).values({ assignmentId, studentId: member.id, ...values });
    return { ok: true };
  });
}

/** Takes one's own work back, with what was said about it, for good. */
export async function takeBackWork(member: Member, assignmentId: number): Promise<{ ok: true } | No<"gone">> {
  const gone = await db().delete(work).where(and(eq(work.assignmentId, assignmentId), eq(work.studentId, member.id))).returning({ id: work.id });
  return gone.length ? { ok: true } : { ok: false, why: "gone" };
}

/** What the author of the course says about it, or something better instead of what they said. "changed": the student handed in something else meanwhile. */
export async function reviewWork(member: Member, id: number, input: unknown): Promise<{ ok: true } | No<"invalid" | "gone" | "changed">> {
  mentorOnly(member);
  const { success, data } = said.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  return db().transaction(async (tx) => {
    const [found] = await tx
      .select({ authorId: courses.authorId, isAnswered, revision: work.revision, lastSave: work.lastSave })
      .from(work)
      .innerJoin(courseAssignments, eq(courseAssignments.id, work.assignmentId))
      .innerJoin(courses, eq(courses.id, courseAssignments.courseId))
      .where(eq(work.id, id))
      .for("update", { of: work });
    // Nobody else learns whether it is there.
    if (!found || found.authorId !== member.id) return { ok: false, why: "gone" };
    if (found.lastSave === data.save) return { ok: true };
    if (!found.isAnswered) throw new NotAllowed();
    if (found.revision !== data.revision) return { ok: false, why: "changed" };
    await tx.update(work).set({ state: data.state, feedback: data.feedback, reviewedAt: new Date(), revision: data.revision + 1, lastSave: data.save }).where(eq(work.id, id));
    return { ok: true };
  });
}

export const workPerStep = 10;
const waits = eq(work.state, "submitted");
/** Whether the author has a page that is open for sessions. */
const isOpen = sql<boolean>`exists (select from ${mentorProfiles} where ${mentorProfiles.memberId} = ${courses.authorId} and ${mentorProfiles.open} and ${mentorProfiles.suspendedAt} is null)`;

async function listed(where: SQL, order: SQL[], steps: number) {
  const [{ total }] = (await db()
    .select({ total: count() })
    .from(work)
    .innerJoin(courseAssignments, eq(courseAssignments.id, work.assignmentId))
    .innerJoin(courses, eq(courses.id, courseAssignments.courseId))
    .where(where)) as [{ total: number }];
  const shown = Math.min(Math.max(1, Number.isInteger(steps) ? steps : 1), Math.max(1, Math.ceil(total / workPerStep)));
  if (!total) return { work: [], total, steps: shown };
  const found = await db()
    .select({
      id: work.id,
      student: { id: members.id, name: members.name },
      link: work.link,
      notes: work.notes,
      state: work.state,
      handedInAt: work.handedInAt,
      feedback: work.feedback,
      reviewedAt: work.reviewedAt,
      revision: work.revision,
      assignment: { id: courseAssignments.id, title: courseAssignments.title },
      course: { id: courses.id, title: courses.title, author: courses.authorName, authorId: courses.authorId, published: sql<boolean>`${isPublished}` },
      /** Whether the author looks at work now. */
      answers: isAnswered,
      /** Whether a session about it can be asked for. */
      open: sql<boolean>`${isPublished} and ${isAnswered} and ${isOpen}`,
    })
    .from(work)
    .innerJoin(members, eq(members.id, work.studentId))
    .innerJoin(courseAssignments, eq(courseAssignments.id, work.assignmentId))
    .innerJoin(courses, eq(courses.id, courseAssignments.courseId))
    .where(where)
    .orderBy(...order, desc(work.id))
    .limit(shown * workPerStep);
  return { work: found, total, steps: shown };
}
export type Work = Awaited<ReturnType<typeof listed>>["work"][number];

/** What this member handed in for one assignment, or undefined. */
export const workOn = async (member: Pick<Member, "id">, assignmentId: number) => (await listed(and(eq(work.studentId, member.id), eq(work.assignmentId, assignmentId))!, [], 1)).work[0];

/** All that this member handed in, also for a course that isn't published any more: it is theirs. What happened last is on top. */
export const workBy = (member: Member, steps = 1) => listed(eq(work.studentId, member.id), [desc(sql`greatest(${work.handedInAt}, ${work.reviewedAt})`)], steps);

/** What students handed in for this mentor's courses: what waits first, whoever waits longest on top, and then what was looked at last. */
export async function workFor(member: Member | undefined, steps = 1) {
  mentorOnly(member);
  return listed(eq(courses.authorId, member.id), [desc(waits), asc(sql`case when ${waits} then ${work.handedInAt} end`), desc(work.reviewedAt)], steps);
}

/** How much work waits for this member. Nothing while they can't answer. */
export async function waitingWork(member: Member) {
  const [found] = await db()
    .select({ total: count() })
    .from(work)
    .innerJoin(courseAssignments, eq(courseAssignments.id, work.assignmentId))
    .innerJoin(courses, eq(courses.id, courseAssignments.courseId))
    .where(and(waits, eq(courses.authorId, member.id), isAnswered));
  return found!.total;
}

/** What this member handed in for an assignment of this mentor, to ask for a session about it. */
export async function workToTalkAbout(member: Member, mentorId: string, assignmentId: number | undefined) {
  const found = assignmentId === undefined ? undefined : await workOn(member, assignmentId);
  if (!found?.course.published || found.course.authorId !== mentorId) return undefined;
  return { title: found.assignment.title, link: found.link, course: found.course.id };
}
export type WorkToTalkAbout = NonNullable<Awaited<ReturnType<typeof workToTalkAbout>>>;
