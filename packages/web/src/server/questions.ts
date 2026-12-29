/**
 * Questions under a lesson. A reader asks, and only the author of the course answers, once. After that everyone reads
 * both. Before that, only the two and the admins do. Nothing here comes from a course that isn't published.
 * docs/decisions/020-questions-under-lessons.md
 */
import { and, asc, count, desc, eq, gt, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { limits } from "../limits";
import { cleanText } from "../text";
import { hasWords, isPublished } from "./courses";
import { db } from "./db";
import { chapters, courses, lessonQuestions, lessons, members, mentorProfiles } from "./db/schema";
import { mentorOnly, NotAllowed, type Member } from "./permissions";

type No<Why> = { ok: false; why: Why };
const plain = (most: number) => z.string().transform(cleanText).pipe(z.string().min(1).max(most));
const question = z.object({ text: plain(limits.question) });
const reply = z.object({ answer: plain(limits.questionAnswer) });

/** Whether the course's author answers questions and looks at work: a mentor, whose page an admin didn't suspend. They don't need a page. */
export const isAnswered = sql<boolean>`exists (select from ${members} left join ${mentorProfiles} on ${mentorProfiles.memberId} = ${members.id} where ${members.id} = ${courses.authorId} and ${members.role} = 'mentor' and ${mentorProfiles.suspendedAt} is null)`;
/** Only what readers see. */
const isRead = and(isPublished, hasWords);
const isPublic = and(isNotNull(lessonQuestions.answeredAt), isNull(lessonQuestions.hiddenAt));
const waits = and(isNull(lessonQuestions.answeredAt), isNull(lessonQuestions.hiddenAt));

/** Whether readers can ask under the lessons of this course. */
export async function takesQuestions(courseId: number) {
  const [found] = await db().select({ yes: isAnswered }).from(courses).where(and(isPublished, eq(courses.id, courseId)));
  return found?.yes ?? false;
}

/** Asks under a lesson. The same question again, such as after an answer that got lost, asks nothing new and is fine. */
export async function askQuestion(member: Member, lessonId: number, input: unknown): Promise<{ ok: true } | No<"invalid" | "gone" | "closed" | "too-many">> {
  const { success, data } = question.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  return db().transaction(async (tx) => {
    // Two at once from one member wait for each other, so both are counted.
    const [here] = await tx.select({ id: members.id }).from(members).where(eq(members.id, member.id)).for("no key update");
    if (!here) throw new NotAllowed();
    const [lesson] = await tx
      .select({ courseId: courses.id, authorId: courses.authorId, isAnswered })
      .from(lessons)
      .innerJoin(chapters, eq(chapters.id, lessons.chapterId))
      .innerJoin(courses, eq(courses.id, chapters.courseId))
      .where(and(isRead, eq(lessons.id, lessonId)))
      .for("share", { of: [lessons, courses] });
    if (!lesson) return { ok: false, why: "gone" };
    if (lesson.authorId === member.id) throw new NotAllowed();
    if (!lesson.isAnswered) return { ok: false, why: "closed" };
    const mine = eq(lessonQuestions.askerId, member.id);
    if (await tx.$count(lessonQuestions, and(mine, waits, eq(lessonQuestions.lessonId, lessonId), eq(lessonQuestions.text, data.text)))) return { ok: true };
    const [asked] = await tx
      .select({
        today: sql<number>`count(*) filter (where ${gt(lessonQuestions.createdAt, sql`now() - interval '1 day'`)})::int`,
        waiting: sql<number>`count(*) filter (where ${and(waits, eq(chapters.courseId, lesson.courseId))})::int`,
      })
      .from(lessonQuestions)
      .innerJoin(lessons, eq(lessons.id, lessonQuestions.lessonId))
      .innerJoin(chapters, eq(chapters.id, lessons.chapterId))
      .where(mine);
    if (asked!.today >= limits.questionsPerDay || asked!.waiting >= limits.questionsWaiting) return { ok: false, why: "too-many" };
    await tx.insert(lessonQuestions).values({ lessonId, askerId: member.id, text: data.text });
    return { ok: true };
  });
}

/** Takes a question back that nobody answered yet. An answered one stays: the answer isn't theirs, and helps others. */
export async function withdrawQuestion(member: Member, id: number): Promise<{ ok: true } | No<"gone" | "changed">> {
  const own = and(eq(lessonQuestions.id, id), eq(lessonQuestions.askerId, member.id));
  const gone = await db().delete(lessonQuestions).where(and(own, isNull(lessonQuestions.answeredAt))).returning({ id: lessonQuestions.id });
  if (gone.length) return { ok: true };
  return { ok: false, why: (await db().$count(lessonQuestions, own)) ? "changed" : "gone" };
}

/** Changes a question, for whoever `may`. Nobody else learns whether it is there. */
async function change(id: number, may: (found: { authorId: string | null; isAnswered: boolean; hiddenByAdmin: boolean }) => boolean, values: Partial<Record<keyof typeof lessonQuestions.$inferInsert, unknown>>): Promise<{ ok: true } | No<"gone">> {
  return db().transaction(async (tx) => {
    const [found] = await tx
      .select({ authorId: courses.authorId, isAnswered, hiddenByAdmin: lessonQuestions.hiddenByAdmin })
      .from(lessonQuestions)
      .innerJoin(lessons, eq(lessons.id, lessonQuestions.lessonId))
      .innerJoin(chapters, eq(chapters.id, lessons.chapterId))
      .innerJoin(courses, eq(courses.id, chapters.courseId))
      .where(and(isRead, eq(lessonQuestions.id, id)))
      .for("update", { of: lessonQuestions });
    if (!found) return { ok: false, why: "gone" };
    if (!may(found)) throw new NotAllowed();
    await tx.update(lessonQuestions).set(values as object).where(eq(lessonQuestions.id, id));
    return { ok: true };
  });
}

/** The author's answer, or a better one instead of the one they gave. */
export async function answerQuestion(member: Member, id: number, input: unknown): Promise<{ ok: true } | No<"gone" | "invalid">> {
  const { success, data } = reply.safeParse(input);
  if (!success) return { ok: false, why: "invalid" };
  return change(id, (found) => found.authorId === member.id && found.isAnswered, { answer: data.answer, answeredAt: sql`coalesce(${lessonQuestions.answeredAt}, now())` });
}

/** Takes a question and its answer away from readers, or shows them again: its author's to do, or an admin's. */
export async function hideQuestion(member: Member, id: number, hidden: boolean) {
  const may = (found: { authorId: string | null; hiddenByAdmin: boolean }) => member.isAdmin || (found.authorId === member.id && (hidden || !found.hiddenByAdmin));
  return change(id, may, hidden ? { hiddenAt: sql`coalesce(${lessonQuestions.hiddenAt}, now())`, ...(member.isAdmin && { hiddenByAdmin: true }) } : { hiddenAt: null, hiddenByAdmin: false });
}

export const questionsPerStep = 10;

async function listed(which: SQL | undefined, order: SQL[], steps: number) {
  const where = and(isRead, which);
  const base = db()
    .select({
      id: lessonQuestions.id,
      asker: { id: members.id, name: members.name },
      text: lessonQuestions.text,
      at: lessonQuestions.createdAt,
      answer: lessonQuestions.answer,
      answeredAt: lessonQuestions.answeredAt,
      hiddenAt: lessonQuestions.hiddenAt,
      hiddenByAdmin: lessonQuestions.hiddenByAdmin,
      lesson: { id: lessons.id, title: lessons.title },
      course: { id: courses.id, title: courses.title, author: courses.authorName, authorId: courses.authorId },
    })
    .from(lessonQuestions)
    .innerJoin(members, eq(members.id, lessonQuestions.askerId))
    .innerJoin(lessons, eq(lessons.id, lessonQuestions.lessonId))
    .innerJoin(chapters, eq(chapters.id, lessons.chapterId))
    .innerJoin(courses, eq(courses.id, chapters.courseId))
    .where(where)
    .$dynamic();
  const [found] = await db()
    .select({ total: count() })
    .from(lessonQuestions)
    .innerJoin(lessons, eq(lessons.id, lessonQuestions.lessonId))
    .innerJoin(chapters, eq(chapters.id, lessons.chapterId))
    .innerJoin(courses, eq(courses.id, chapters.courseId))
    .where(where);
  const total = found!.total;
  const shown = Math.min(Math.max(1, Number.isInteger(steps) ? steps : 1), Math.max(1, Math.ceil(total / questionsPerStep)));
  return { questions: total ? await base.orderBy(...order, desc(lessonQuestions.id)).limit(shown * questionsPerStep) : [], total, steps: shown };
}
export type Question = Awaited<ReturnType<typeof listed>>["questions"][number];

/** What this reader sees under a lesson: what is answered, the newest answer first. Before that, on top, what waits: their own, and all of it for the author and for admins, who see the hidden ones too. */
export const questionsUnder = (reader: Pick<Member, "id" | "isAdmin"> | undefined, lessonId: number, steps = 1) =>
  listed(
    and(eq(lessonQuestions.lessonId, lessonId), reader?.isAdmin ? undefined : or(isPublic, reader && or(eq(lessonQuestions.askerId, reader.id), eq(courses.authorId, reader.id)))),
    [desc(waits!), desc(sql`coalesce(${lessonQuestions.answeredAt}, ${lessonQuestions.createdAt})`)],
    steps,
  );

/** What readers asked under this mentor's lessons: what waits first, whoever waited longest on top, and then the newest answers. */
export async function questionsFor(member: Member | undefined, steps = 1) {
  mentorOnly(member);
  return listed(eq(courses.authorId, member.id), [desc(waits!), asc(sql`case when ${waits} then ${lessonQuestions.createdAt} end`), desc(sql`coalesce(${lessonQuestions.answeredAt}, ${lessonQuestions.createdAt})`)], steps);
}

/** What this member asked, the latest answer or question first. */
export const questionsBy = (member: Member, steps = 1) => listed(eq(lessonQuestions.askerId, member.id), [desc(sql`coalesce(${lessonQuestions.answeredAt}, ${lessonQuestions.createdAt})`)], steps);

/** How many questions wait for this member's answer. */
export async function waitingQuestions(member: Member) {
  const [found] = await db()
    .select({ total: count() })
    .from(lessonQuestions)
    .innerJoin(lessons, eq(lessons.id, lessonQuestions.lessonId))
    .innerJoin(chapters, eq(chapters.id, lessons.chapterId))
    .innerJoin(courses, eq(courses.id, chapters.courseId))
    .where(and(isRead, waits, eq(courses.authorId, member.id), isAnswered));
  return found!.total;
}
