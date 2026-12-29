/**
 * Assignments of a course: something small to build, to practise what the lessons say. Its author writes them, and
 * everyone reads them while the course is published. docs/decisions/022-assignments.md
 */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { limits } from "../limits";
import { cleanLine, cleanText } from "../text";
import { hasWords, isPublished } from "./courses";
import { db } from "./db";
import { assignmentSubmissions, chapters, courseAssignments, courses, lessons } from "./db/schema";
import { isMine, mentorOnly, type Member } from "./permissions";
import { saving } from "./writing";

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
type No<Why> = { ok: false; why: Why };

const written = saving.extend({
  title: z.string().transform(cleanLine).pipe(z.string().min(1).max(limits.assignmentTitle)),
  instructions: z.string().transform(cleanText).pipe(z.string().min(1).max(limits.assignmentText)),
  /** The chapter it comes after, or null for the end of the course. */
  chapter: z.int().positive().max(2_147_483_647).nullable(),
});
export type AssignmentInput = z.input<typeof written>;

const isOfCourse = async (tx: Tx, courseId: number, chapter: number | null) => chapter === null || (await tx.$count(chapters, and(eq(chapters.id, chapter), eq(chapters.courseId, courseId)))) > 0;

/** Adds one to a course of theirs. "gone" for any other course. The same save again adds nothing new. */
export async function addAssignment(member: Member, courseId: number, input: unknown): Promise<{ ok: true; id: number } | No<"invalid" | "gone" | "too-many">> {
  mentorOnly(member);
  const { success, data } = written.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const { title, instructions, chapter, save } = data;
  return db().transaction(async (tx) => {
    // One after the other, so two at once don't go over the limit.
    const [course] = await tx.select({ id: courses.id }).from(courses).where(and(eq(courses.id, courseId), isMine(member))).for("no key update");
    if (!course) return { ok: false, why: "gone" };
    const before = await tx.select({ id: courseAssignments.id, lastSave: courseAssignments.lastSave, position: courseAssignments.position }).from(courseAssignments).where(eq(courseAssignments.courseId, courseId)).orderBy(desc(courseAssignments.position));
    const same = before.find(({ lastSave }) => lastSave === save);
    if (same) return { ok: true, id: same.id };
    if (before.length >= limits.assignmentsPerCourse) return { ok: false, why: "too-many" };
    if (!(await isOfCourse(tx, courseId, chapter))) return { ok: false, why: "invalid" };
    const [made] = await tx.insert(courseAssignments).values({ courseId, chapterId: chapter, title, instructions, position: (before[0]?.position ?? -1) + 1, lastSave: save }).returning({ id: courseAssignments.id });
    return { ok: true, id: made!.id };
  });
}

/** Changes one of theirs. Readers of a published course see it at once. */
export async function changeAssignment(member: Member, id: number, input: unknown): Promise<{ ok: true } | No<"invalid" | "gone" | "changed">> {
  mentorOnly(member);
  const { success, data } = written.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  const { title, instructions, chapter, save, revision } = data;
  return db().transaction(async (tx) => {
    const [found] = await tx
      .select({ courseId: courseAssignments.courseId, revision: courseAssignments.revision, lastSave: courseAssignments.lastSave })
      .from(courseAssignments)
      .innerJoin(courses, eq(courses.id, courseAssignments.courseId))
      .where(and(eq(courseAssignments.id, id), isMine(member)))
      .for("update", { of: courseAssignments });
    if (!found) return { ok: false, why: "gone" };
    if (found.lastSave === save) return { ok: true };
    if (found.revision !== revision) return { ok: false, why: "changed" };
    if (!(await isOfCourse(tx, found.courseId, chapter))) return { ok: false, why: "invalid" };
    await tx.update(courseAssignments).set({ title, instructions, chapterId: chapter, revision: revision + 1, lastSave: save, updatedAt: new Date() }).where(eq(courseAssignments.id, id));
    return { ok: true };
  });
}

/** Deletes one of theirs, with the work that was handed in for it, for good. */
export async function deleteAssignment(member: Member, id: number): Promise<{ ok: true } | No<"gone">> {
  mentorOnly(member);
  const own = db().select({ id: courses.id }).from(courses).where(isMine(member));
  const gone = await db().delete(courseAssignments).where(and(eq(courseAssignments.id, id), sql`${courseAssignments.courseId} in ${own}`)).returning({ id: courseAssignments.id });
  return gone.length ? { ok: true } : { ok: false, why: "gone" };
}

const row = { id: courseAssignments.id, title: courseAssignments.title };
/** In the order of the chapters, and at last what comes at the end of the course. */
const inOrder = [sql`${chapters.position} nulls last`, asc(chapters.id), asc(courseAssignments.position), asc(courseAssignments.id)];

/** All of one course of theirs, and how many students handed in work for each. */
export async function myAssignments(member: Member, courseId: number) {
  mentorOnly(member);
  return db()
    .select({ ...row, chapter: { id: chapters.id, title: chapters.title }, handedIn: db().$count(assignmentSubmissions, eq(assignmentSubmissions.assignmentId, courseAssignments.id)) })
    .from(courseAssignments)
    .innerJoin(courses, eq(courses.id, courseAssignments.courseId))
    .leftJoin(chapters, eq(chapters.id, courseAssignments.chapterId))
    .where(and(eq(courseAssignments.courseId, courseId), isMine(member)))
    .orderBy(...inOrder);
}

/** One of a course of theirs, to change it. */
export async function myAssignment(member: Member, courseId: number, id: number) {
  mentorOnly(member);
  const [found] = await db()
    .select({ ...row, instructions: courseAssignments.instructions, chapterId: courseAssignments.chapterId, revision: courseAssignments.revision })
    .from(courseAssignments)
    .innerJoin(courses, eq(courses.id, courseAssignments.courseId))
    .where(and(eq(courseAssignments.id, id), eq(courseAssignments.courseId, courseId), isMine(member)));
  return found;
}

/** A chapter that readers see. After any other one, an assignment comes at the end for them. */
const isRead = sql`exists (select from ${lessons} where ${lessons.chapterId} = ${chapters.id} and ${hasWords})`;
const published = () =>
  db()
    .select({ ...row, instructions: courseAssignments.instructions, course: { id: courses.id, title: courses.title, author: courses.authorName, authorId: courses.authorId }, chapter: { id: chapters.id, title: chapters.title } })
    .from(courseAssignments)
    .innerJoin(courses, and(eq(courses.id, courseAssignments.courseId), isPublished))
    .leftJoin(chapters, and(eq(chapters.id, courseAssignments.chapterId), isRead))
    .$dynamic();
export type Assignment = Awaited<ReturnType<typeof published>>[number];

/** All of a published course, for everyone. */
export const assignmentsOf = (courseId: number) => published().where(eq(courseAssignments.courseId, courseId)).orderBy(...inOrder);

/** One of a published course, or undefined. */
export async function publishedAssignment(courseId: number, id: number) {
  const [found] = await published().where(and(eq(courseAssignments.id, id), eq(courseAssignments.courseId, courseId)));
  return found;
}

/** Those of every published course, for the sitemap. */
export const assignmentAddresses = (most: number) =>
  db()
    .select({ ...row, course: { id: courses.id, title: courses.title } })
    .from(courseAssignments)
    .innerJoin(courses, and(eq(courses.id, courseAssignments.courseId), isPublished))
    .orderBy(asc(courseAssignments.id))
    .limit(most);
