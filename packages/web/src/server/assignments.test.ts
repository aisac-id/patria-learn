import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { DELETE as remove, PUT as change } from "../app/api/assignments/[assignment]/route";
import { POST as add } from "../app/api/my-courses/[course]/assignments/route";
import { limits } from "../limits";
import { addAssignment, assignmentAddresses, assignmentsOf, changeAssignment, deleteAssignment, myAssignment, myAssignments, publishedAssignment } from "./assignments";
import { useTestDatabase } from "./db/for-tests";
import { chapters, courseAssignments, courses, lessons, members, topics } from "./db/schema";
import { currentMember } from "./member";
import { NotAllowed, type Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "student", isAdmin: false, ...more });
const [ana, budi] = [member("ana", { role: "mentor" }), member("budi", { role: "mentor" })];
const [wulan, sari] = [member("wulan"), member("sari", { isAdmin: true })];
const no = (why: string) => ({ ok: false, why });
let saves = 0;
const input = (more: object = {}) => ({ title: "A page of cards", instructions: "Build one.", chapter: null, revision: 0, save: `save-number-${++saves}`, by: "hand", ...more });
let db: Awaited<ReturnType<typeof useTestDatabase>>;
let topicId = 0;
beforeAll(async () => {
  db = await useTestDatabase();
  topicId = (await db.select().from(topics).limit(1))[0]!.id;
}, 30_000);
/** Course 1 is Ana's and published: chapter 1 has a lesson, chapter 2 has only an empty one. Course 2 is a draft of hers with chapter 3. Course 3 is Budi's, with chapter 4. */
beforeEach(async () => {
  await db.execute(sql`truncate members, courses restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  const course = (title: string, status: "published" | "draft", authorId: string) => ({ title, description: "x", level: "Beginner" as const, topicId, authorId, authorName: authorId, status, publishedAt: status === "published" ? new Date() : null });
  await db.insert(courses).values([course("Grid", "published", "ana"), course("Draft", "draft", "ana"), course("Git", "published", "budi")]);
  await db.insert(chapters).values([[1, "Rows", 0], [1, "Areas", 1], [2, "Later", 0], [3, "Commits", 0]].map(([courseId, title, position]) => ({ courseId: Number(courseId), title: String(title), position: Number(position) })));
  await db.insert(lessons).values([1, 2, 3, 4].map((chapterId) => ({ chapterId, title: "One", position: 0, body: {}, empty: chapterId === 2 })));
});
const stored = async (id = 1) => (await db.select().from(courseAssignments).where(eq(courseAssignments.id, id)))[0];

describe("adding one", () => {
  test("everyone reads it, with its lines and never with what isn't theirs to know", async () => {
    expect(await addAssignment(ana, 1, input({ title: " A page\n of cards ", instructions: " Build\r\none. ", chapter: 1 }))).toEqual({ ok: true, id: 1 });
    const one = { id: 1, title: "A page of cards", instructions: "Build\none.", course: { id: 1, title: "Grid", author: "ana", authorId: "ana" }, chapter: { id: 1, title: "Rows" } };
    expect(await assignmentsOf(1)).toEqual([one]);
    expect(await publishedAssignment(1, 1)).toEqual(one);
  });

  test("the same one sent again is added once, also at the same moment", async () => {
    const one = input();
    expect(await Promise.all([1, 2, 3].map(() => addAssignment(ana, 1, one)))).toEqual([1, 2, 3].map(() => ({ ok: true, id: 1 })));
    expect(await db.$count(courseAssignments)).toBe(1);
  });

  test.each<[string, object]>([
    ["no title", { title: " \u200b" }],
    ["too long a title", { title: "a".repeat(limits.assignmentTitle + 1) }],
    ["no text", { instructions: "\n" }],
    ["too long a text", { instructions: "a".repeat(limits.assignmentText + 1) }],
    ["a chapter of another course", { chapter: 4 }],
    ["a chapter that isn't there", { chapter: 99 }],
    ["no word about a chapter", { chapter: undefined }],
    ["no id of the save", { save: "" }],
  ])("not with %s", async (_, wrong) => {
    expect(await addAssignment(ana, 1, input(wrong))).toEqual(no("invalid"));
    expect(await db.$count(courseAssignments)).toBe(0);
  });

  test("a course has a most, also when two come at once", async () => {
    await db.insert(courseAssignments).values(Array.from({ length: limits.assignmentsPerCourse - 1 }, (_, position) => ({ courseId: 1, title: "x", instructions: "x", position })));
    const got = await Promise.all([1, 2].map(() => addAssignment(ana, 1, input())));
    expect(got.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(got).toContainEqual(no("too-many"));
    // Another course has room.
    expect((await addAssignment(ana, 2, input())).ok).toBe(true);
  });

  test("only to a course of one's own, and only as a mentor", async () => {
    expect(await addAssignment(ana, 3, input())).toEqual(no("gone"));
    expect(await addAssignment(ana, 99, input())).toEqual(no("gone"));
    for (const other of [wulan, sari]) await expect(addAssignment(other, 1, input())).rejects.toThrow(NotAllowed);
    expect(await db.$count(courseAssignments)).toBe(0);
  });
});

describe("changing and deleting one", () => {
  beforeEach(async () => {
    await addAssignment(ana, 1, input());
  });

  test("changes it once, and refuses what was typed over an older one", async () => {
    const next = input({ title: "Two pages", chapter: 1 });
    expect(await changeAssignment(ana, 1, next)).toEqual({ ok: true });
    expect(await changeAssignment(ana, 1, next)).toEqual({ ok: true });
    expect(await stored()).toMatchObject({ title: "Two pages", chapterId: 1, revision: 1 });
    expect(await changeAssignment(ana, 1, input({ title: "Three" }))).toEqual(no("changed"));
    expect(await changeAssignment(ana, 1, input({ title: "", revision: 1 }))).toEqual(no("invalid"));
    expect(await changeAssignment(ana, 1, input({ chapter: 4, revision: 1 }))).toEqual(no("invalid"));
    expect(await stored()).toMatchObject({ title: "Two pages", chapterId: 1, revision: 1 });
  });

  test("nobody else changes, deletes or finds it among theirs", async () => {
    expect(await changeAssignment(budi, 1, input())).toEqual(no("gone"));
    expect(await deleteAssignment(budi, 1)).toEqual(no("gone"));
    expect([await myAssignments(budi, 1), await myAssignment(budi, 1, 1), await myAssignment(ana, 2, 1)]).toEqual([[], undefined, undefined]);
    for (const other of [wulan, sari]) {
      await expect(changeAssignment(other, 1, input())).rejects.toThrow(NotAllowed);
      await expect(deleteAssignment(other, 1)).rejects.toThrow(NotAllowed);
      await expect(myAssignments(other, 1)).rejects.toThrow(NotAllowed);
      await expect(myAssignment(other, 1, 1)).rejects.toThrow(NotAllowed);
    }
    expect(await stored()).toMatchObject({ title: "A page of cards", revision: 0 });
    expect(await myAssignment(ana, 1, 1)).toEqual({ id: 1, title: "A page of cards", instructions: "Build one.", chapterId: null, revision: 0 });
  });

  test("it is deleted for good, and its place isn't given to the next one", async () => {
    await addAssignment(ana, 1, input({ title: "Second" }));
    expect(await deleteAssignment(ana, 1)).toEqual({ ok: true });
    expect(await deleteAssignment(ana, 1)).toEqual(no("gone"));
    await addAssignment(ana, 1, input({ title: "Third" }));
    expect((await myAssignments(ana, 1)).map(({ title }) => title)).toEqual(["Second", "Third"]);
  });
});

describe("where it comes", () => {
  test("in the order of the chapters, and at last at the end of the course", async () => {
    for (const [title, chapter] of [["End", null], ["After two", 2], ["After one", 1], ["After one too", 1]]) await addAssignment(ana, 1, input({ title, chapter }));
    expect((await myAssignments(ana, 1)).map(({ title, chapter }) => [title, chapter?.title])).toEqual([["After one", "Rows"], ["After one too", "Rows"], ["After two", "Areas"], ["End", undefined]]);
    // Readers don't see a chapter without a lesson to read, so it isn't named to them.
    expect((await assignmentsOf(1)).map(({ title, chapter }) => [title, chapter?.title])).toEqual([["After one", "Rows"], ["After one too", "Rows"], ["End", undefined], ["After two", undefined]]);
  });

  test("a chapter that is deleted leaves it at the end of the course", async () => {
    await addAssignment(ana, 1, input({ chapter: 1 }));
    await db.delete(chapters).where(eq(chapters.id, 1));
    expect(await myAssignments(ana, 1)).toEqual([{ id: 1, title: "A page of cards", chapter: null, handedIn: 0 }]);
  });
});

test("nobody reads one of a course that isn't published, or under another course", async () => {
  await addAssignment(ana, 2, input());
  expect([await assignmentsOf(2), await publishedAssignment(2, 1)]).toEqual([[], undefined]);
  await db.update(courses).set({ status: "published", publishedAt: new Date() }).where(eq(courses.id, 2));
  expect(await publishedAssignment(2, 1)).toBeDefined();
  expect(await publishedAssignment(1, 1)).toBeUndefined();
  expect(await assignmentAddresses(10)).toEqual([{ id: 1, title: "A page of cards", course: { id: 2, title: "Draft" } }]);
  await db.update(courses).set({ takenOffAt: new Date(), status: "unpublished" }).where(eq(courses.id, 2));
  expect([await assignmentsOf(2), await publishedAssignment(2, 1), await assignmentAddresses(10)]).toEqual([[], undefined, []]);
});

test("the addresses answer in numbers, only to this site's own pages", async () => {
  const send = async (work: typeof add | typeof change, part: object, body?: object, origin = "http://site.test") => {
    const got = await (work as (request: Request, props: { params: Promise<object> }) => Promise<Response>)(new Request("http://site.test/x", { method: "POST", headers: { origin }, body: body && JSON.stringify(body) }), { params: Promise.resolve(part) });
    return [got.status, await got.json()];
  };
  const as = (who?: Member) => vi.mocked(currentMember).mockResolvedValue(who);
  as(undefined);
  expect((await send(add, { course: "1" }, input()))[0]).toBe(401);
  as(wulan);
  expect((await send(add, { course: "1" }, input()))[0]).toBe(403);
  as(ana);
  expect((await send(add, { course: "1" }, input(), "http://other.test"))[0]).toBe(403);
  expect((await send(add, { course: "x" }, input()))[0]).toBe(404);
  expect(await send(add, { course: "1" }, input())).toEqual([200, { ok: true, id: 1 }]);
  expect(await send(change, { assignment: "1" }, input({ title: "Two" }))).toEqual([200, { ok: true }]);
  expect((await send(change, { assignment: "1" }, input()))[0]).toBe(409);
  expect((await send(change, { assignment: "0" }, input()))[0]).toBe(404);
  expect((await send(remove, { assignment: "x" }))[0]).toBe(404);
  expect(await send(remove, { assignment: "1" })).toEqual([200, { ok: true }]);
  expect((await send(remove, { assignment: "1" }))[0]).toBe(404);
});
