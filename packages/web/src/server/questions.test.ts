import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as ask } from "../app/api/lessons/[lesson]/questions/route";
import { PUT as reply } from "../app/api/questions/[question]/answer/route";
import { DELETE as showAgain, PUT as hide } from "../app/api/questions/[question]/hidden/route";
import { DELETE as takeBack } from "../app/api/questions/[question]/route";
import { limits } from "../limits";
import { useTestDatabase } from "./db/for-tests";
import { chapters, courses, lessonQuestions, lessons, members, mentorProfiles, topics } from "./db/schema";
import { currentMember } from "./member";
import { NotAllowed, type Member } from "./permissions";
import { answerQuestion, askQuestion, hideQuestion, questionsBy, questionsFor, questionsPerStep, questionsUnder, takesQuestions, waitingQuestions, withdrawQuestion } from "./questions";
import { waitingFor } from "./waiting";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "student", isAdmin: false, ...more });
const [ana, budi] = [member("ana", { role: "mentor" }), member("budi", { role: "mentor" })];
const [wulan, tono, sari] = [member("wulan"), member("tono"), member("sari", { isAdmin: true })];
const everyone = { visitor: undefined, asker: wulan, "another member": tono, "another mentor": budi, author: ana, admin: sari };
const no = (why: string) => ({ ok: false, why });
const yes = { ok: true };
let db: Awaited<ReturnType<typeof useTestDatabase>>;
/** Ana's course has two lessons, and one without words. Budi's has one. */
const [areas, gaps, empty, ofBudi] = [1, 2, 3, 4];
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
beforeEach(async () => {
  await db.execute(sql`truncate members, courses, mentor_profiles, lesson_questions restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan, tono, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  const [topic] = await db.select().from(topics).limit(1);
  await db.insert(courses).values(["ana", "budi"].map((id) => ({ title: `Of ${id}`, description: "x", level: "Beginner" as const, topicId: topic!.id, authorId: id, authorName: id, status: "published" as const, publishedAt: new Date() })));
  await db.insert(chapters).values([1, 2].map((courseId) => ({ courseId, title: "One", position: 0 })));
  const body = { type: "doc", content: [] };
  await db.insert(lessons).values([["Areas", 1, false], ["Gaps", 1, false], ["Later", 1, true], ["Merging", 2, false]].map(([title, chapterId, none], position) => ({ title: title as string, chapterId: chapterId as number, empty: none as boolean, body, position })));
});
const all = () => db.select().from(lessonQuestions).orderBy(lessonQuestions.id);
const texts = async (reader: Member | undefined, lesson = areas) => (await questionsUnder(reader, lesson)).questions.map(({ text }) => text);
/** Asks and answers, as many days ago as told. */
async function put(text: string, { by = wulan, lesson = areas, answer, days = 0 }: { by?: Member; lesson?: number; answer?: string; days?: number } = {}) {
  const at = new Date(Date.now() - days * 86_400_000);
  return (await db.insert(lessonQuestions).values({ lessonId: lesson, askerId: by.id, text, createdAt: at, ...(answer && { answer, answeredAt: at }) }).returning())[0]!.id;
}
const suspend = () => db.insert(mentorProfiles).values({ memberId: "ana", headline: "x", bio: "x", timeZone: "UTC", suspendedAt: new Date() });

describe("asking", () => {
  test("a member asks, and until the author answers only the two and the admins see it", async () => {
    expect(await askQuestion(wulan, areas, { text: "  Can two cards\r\nshare one? " })).toEqual(yes);
    for (const [who, reader] of Object.entries(everyone)) expect(await texts(reader), who).toEqual(["asker", "author", "admin"].includes(who) ? ["Can two cards\nshare one?"] : []);
    expect(await answerQuestion(ana, 1, { answer: " Yes.\n" })).toEqual(yes);
    for (const [who, reader] of Object.entries(everyone)) expect((await questionsUnder(reader, areas)).questions, who).toEqual([expect.objectContaining({ id: 1, asker: { id: "wulan", name: "wulan" }, answer: "Yes.", answeredAt: expect.any(Date), course: { id: 1, title: "Of ana", author: "ana", authorId: "ana" }, lesson: { id: areas, title: "Areas" } })]);
    expect(await texts(undefined, gaps)).toEqual([]);
  });

  test("the same question again asks nothing new, also at the same moment", async () => {
    expect(await Promise.all([1, 2, 3].map(() => askQuestion(wulan, areas, { text: "Why?" })))).toEqual([yes, yes, yes]);
    expect(await all()).toHaveLength(1);
    // Under another lesson it is another question, and so is that of someone else.
    await askQuestion(wulan, gaps, { text: "Why?" });
    await askQuestion(tono, areas, { text: "Why?" });
    expect(await all()).toHaveLength(3);
  });

  test("three may wait in one course, and ten can be asked in a day", async () => {
    for (let at = 0; at < limits.questionsWaiting; at++) expect(await askQuestion(wulan, at % 2 ? areas : gaps, { text: `Number ${at}` })).toEqual(yes);
    expect(await askQuestion(wulan, areas, { text: "One more" })).toEqual(no("too-many"));
    expect(await askQuestion(wulan, ofBudi, { text: "One more" })).toEqual(yes);
    expect(await askQuestion(tono, areas, { text: "One more" })).toEqual(yes);
    // An answer makes room, and so does hiding one.
    await answerQuestion(ana, 1, { answer: "Yes" });
    expect(await askQuestion(wulan, areas, { text: "One more" })).toEqual(yes);
    await hideQuestion(ana, 2, true);
    expect(await askQuestion(wulan, areas, { text: "Two more" })).toEqual(yes);
    await db.update(lessonQuestions).set({ answer: "Yes", answeredAt: new Date() });
    const today = (await all()).filter(({ askerId }) => askerId === "wulan").length;
    for (let at = today; at < limits.questionsPerDay; at++) await put(`Day ${at}`, { answer: "Yes" });
    expect(await askQuestion(wulan, areas, { text: "Too much" })).toEqual(no("too-many"));
    await db.update(lessonQuestions).set({ createdAt: new Date(Date.now() - 86_401_000) }).where(eq(lessonQuestions.id, 1));
    expect(await askQuestion(wulan, areas, { text: "Too much" })).toEqual(yes);
  });

  test("of many at the same moment, no more than three wait", async () => {
    const got = await Promise.all(Array.from({ length: 6 }, (_, at) => askQuestion(wulan, areas, { text: `Number ${at}` })));
    expect(got.filter(({ ok }) => ok)).toHaveLength(limits.questionsWaiting);
    expect(await all()).toHaveLength(limits.questionsWaiting);
  });

  test("only under what readers see, and only when its author answers", async () => {
    for (const lesson of [empty, 999]) expect(await askQuestion(wulan, lesson, { text: "Why?" })).toEqual(no("gone"));
    await expect(askQuestion(ana, areas, { text: "Why?" })).rejects.toThrow(NotAllowed);
    expect([await takesQuestions(1), await takesQuestions(999)]).toEqual([true, false]);
    await db.update(members).set({ role: "student" }).where(eq(members.id, "ana"));
    expect([await takesQuestions(1), await askQuestion(wulan, areas, { text: "Why?" })]).toEqual([false, no("closed")]);
    await db.update(members).set({ role: "mentor" });
    await suspend();
    expect([await takesQuestions(1), await askQuestion(wulan, areas, { text: "Why?" })]).toEqual([false, no("closed")]);
    await db.update(courses).set({ status: "unpublished" });
    expect([await takesQuestions(1), await askQuestion(wulan, areas, { text: "Why?" })]).toEqual([false, no("gone")]);
    expect(await all()).toEqual([]);
  });

  test.each([[undefined], ["Why?"], [{}], [{ text: "" }], [{ text: " \u200b\n" }], [{ text: 5 }], [{ text: "a".repeat(limits.question + 1) }]])("%j is refused", async (input) => {
    expect(await askQuestion(wulan, areas, input)).toEqual(no("invalid"));
  });
});

describe("answering and hiding", () => {
  test("only the author answers, and can say it better later, without moving it to the top", async () => {
    const [first] = [await put("Old", { days: 3 }), await put("New", { answer: "Yes", days: 1 })];
    for (const who of [wulan, tono, budi, sari]) await expect(answerQuestion(who, first, { answer: "No" })).rejects.toThrow(NotAllowed);
    expect((await all())[0]).toMatchObject({ answer: null, answeredAt: null });
    expect(await answerQuestion(ana, first, { answer: "Yes" })).toEqual(yes);
    const { answeredAt } = (await all())[0]!;
    expect(await answerQuestion(ana, first, { answer: "Yes, since 2017" })).toEqual(yes);
    expect((await all())[0]).toMatchObject({ answer: "Yes, since 2017", answeredAt });
    expect(await answerQuestion(ana, 999, { answer: "Yes" })).toEqual(no("gone"));
    for (const answer of ["", " \n", "a".repeat(limits.questionAnswer + 1), 5]) expect(await answerQuestion(ana, first, { answer })).toEqual(no("invalid"));
    await suspend();
    await expect(answerQuestion(ana, first, { answer: "No" })).rejects.toThrow(NotAllowed);
  });

  test("the author hides one and shows it again: readers don't see it meanwhile, and the asker sees that", async () => {
    const id = await put("Rude", { answer: "No" });
    for (const who of [wulan, tono, budi]) await expect(hideQuestion(who, id, true)).rejects.toThrow(NotAllowed);
    expect(await hideQuestion(ana, id, true)).toEqual(yes);
    for (const [who, reader] of Object.entries(everyone)) expect(await texts(reader), who).toEqual(["asker", "author", "admin"].includes(who) ? ["Rude"] : []);
    const { hiddenAt } = (await all())[0]!;
    await hideQuestion(ana, id, true);
    expect((await all())[0]).toMatchObject({ hiddenAt, hiddenByAdmin: false });
    expect(await hideQuestion(ana, id, false)).toEqual(yes);
    expect(await texts(undefined)).toEqual(["Rude"]);
    expect(await hideQuestion(ana, 999, true)).toEqual(no("gone"));
  });

  test("what an admin hid, its author can't show again, also when the author hid it first", async () => {
    const id = await put("Rude", { answer: "No" });
    await hideQuestion(ana, id, true);
    expect(await hideQuestion(sari, id, true)).toEqual(yes);
    await expect(hideQuestion(ana, id, false)).rejects.toThrow(NotAllowed);
    await hideQuestion(ana, id, true);
    expect((await all())[0]).toMatchObject({ hiddenByAdmin: true });
    expect(await hideQuestion(sari, id, false)).toEqual(yes);
    expect((await all())[0]).toMatchObject({ hiddenAt: null, hiddenByAdmin: false });
  });

  test("whoever asked takes it back until it is answered, and nobody else does", async () => {
    const [waiting, answered] = [await put("Never mind"), await put("Good one", { answer: "Yes" })];
    for (const who of [ana, tono, sari]) expect(await withdrawQuestion(who, waiting)).toEqual(no("gone"));
    expect([await withdrawQuestion(wulan, waiting), await withdrawQuestion(wulan, answered), await withdrawQuestion(wulan, waiting)]).toEqual([yes, no("changed"), no("gone")]);
    expect((await all()).map(({ id }) => id)).toEqual([answered]);
  });
});

describe("reading", () => {
  test.each(["draft", "unpublished"] as const)("nothing under a course that is %s comes out, for anyone, and nothing there changes", async (status) => {
    const [waiting, answered] = [await put("Secret one"), await put("Secret two", { answer: "Yes" })];
    await db.update(courses).set({ status }).where(eq(courses.id, 1));
    const before = await all();
    for (const [who, reader] of Object.entries(everyone)) expect(await questionsUnder(reader, areas), who).toEqual({ questions: [], total: 0, steps: 1 });
    expect([(await questionsFor(ana)).total, (await questionsBy(wulan)).total, await waitingQuestions(ana)]).toEqual([0, 0, 0]);
    expect([await answerQuestion(ana, waiting, { answer: "Yes" }), await hideQuestion(sari, answered, true)]).toEqual([no("gone"), no("gone")]);
    expect(await all()).toEqual(before);
  });

  test("nor under a lesson whose words are gone", async () => {
    await put("Secret", { answer: "Yes" });
    await db.update(lessons).set({ empty: true });
    for (const reader of Object.values(everyone)) expect(await texts(reader)).toEqual([]);
  });

  test("what waits is on top for who sees it, then the newest answers, a few more with each step", async () => {
    for (let at = 0; at <= questionsPerStep; at++) await put(`Number ${at}`, { by: tono, answer: "Yes", days: 50 - at });
    await put("Mine", { days: 90 });
    expect((await texts(undefined)).slice(0, 2)).toEqual([`Number ${questionsPerStep}`, `Number ${questionsPerStep - 1}`]);
    expect(await texts(wulan)).toEqual(["Mine", ...Array.from({ length: questionsPerStep - 1 }, (_, at) => `Number ${questionsPerStep - at}`)]);
    expect(await questionsUnder(undefined, areas)).toMatchObject({ total: questionsPerStep + 1, steps: 1, questions: { length: questionsPerStep } });
    for (const steps of [2, 99]) expect(await questionsUnder(undefined, areas, steps)).toMatchObject({ steps: 2, questions: { length: questionsPerStep + 1 } });
    for (const steps of [0, -1, 1.5, Number.NaN]) expect((await questionsUnder(undefined, areas, steps)).steps).toBe(1);
  });

  test("the author has them all in one list, whoever waited longest first, and a count that leaves out the hidden ones", async () => {
    await put("Answered", { answer: "Yes", days: 9 });
    await put("Second", { days: 1 });
    await put("First", { lesson: gaps, days: 2 });
    const hidden = await put("Hidden", { days: 5 });
    await put("For Budi", { lesson: ofBudi });
    await hideQuestion(ana, hidden, true);
    expect((await questionsFor(ana)).questions.map(({ text }) => text)).toEqual(["First", "Second", "Hidden", "Answered"]);
    expect([await waitingQuestions(ana), await waitingQuestions(budi), await waitingQuestions(wulan)]).toEqual([2, 1, 0]);
    expect(await waitingFor(ana)).toEqual({ sessions: 0, questions: 2, work: 0 });
    for (const who of [undefined, wulan, sari]) await expect(questionsFor(who)).rejects.toThrow(NotAllowed);
    expect((await questionsBy(wulan)).questions.map(({ text }) => text)).toEqual(["For Budi", "Second", "First", "Hidden", "Answered"]);
    expect((await questionsBy(tono)).total).toBe(0);
    // Nothing they do answers one while they are suspended, so nothing waits for them.
    await suspend();
    expect(await waitingQuestions(ana)).toBe(0);
  });

  test("they go with the lesson, and with whoever asked", async () => {
    await put("One", { answer: "Yes" });
    await put("Two", { by: tono, lesson: gaps });
    await db.delete(members).where(eq(members.id, "wulan"));
    expect((await all()).map(({ text }) => text)).toEqual(["Two"]);
    await db.delete(lessons).where(eq(lessons.id, gaps));
    expect(await all()).toEqual([]);
  });
});

test("each address asks who it is, and refuses a number that can't be one", async () => {
  const id = await put("Why?");
  type Route = (request: Request, context: { params: Promise<{ lesson: string; question: string }> }) => Promise<Response>;
  const call = async (route: Route, number: string, body?: object, origin = "http://site.test") => {
    const answer = await route(new Request("http://site.test/api", { method: "POST", headers: { origin }, body: body && JSON.stringify(body) }), { params: Promise.resolve({ lesson: number, question: number }) });
    return [answer.status, ((await answer.json()) as { why?: string }).why];
  };
  const routes: [Route, Member, object?][] = [[ask, tono, { text: "Why?" }], [reply, ana, { answer: "Yes" }], [hide, ana], [showAgain, ana], [takeBack, wulan]];
  for (const [route, who, body] of routes) {
    vi.mocked(currentMember).mockResolvedValue(undefined);
    expect(await call(route, "1", body)).toEqual([401, "signed-out"]);
    vi.mocked(currentMember).mockResolvedValue(who);
    expect(await call(route, "1", body, "http://evil.example")).toEqual([403, "other-site"]);
    for (const number of ["0", "abc", "99999999999", "999"]) expect(await call(route, number, body)).toEqual([404, "gone"]);
  }
  for (const [route, body] of [[reply, { answer: "No" }], [hide], [showAgain]] as const) {
    vi.mocked(currentMember).mockResolvedValue(tono);
    expect(await call(route, String(id), body)).toEqual([403, "not-allowed"]);
  }
  for (const [route, who, body] of routes.slice(0, 4)) {
    vi.mocked(currentMember).mockResolvedValue(who);
    expect(await call(route, "1", body)).toEqual([200, undefined]);
  }
  vi.mocked(currentMember).mockResolvedValue(wulan);
  expect(await call(takeBack, String(id))).toEqual([409, "changed"]);
});
