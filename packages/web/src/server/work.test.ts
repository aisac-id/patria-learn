import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { DELETE as remove, PUT as send } from "../app/api/assignments/[assignment]/work/route";
import { PUT as review } from "../app/api/work/[work]/route";
import { limits } from "../limits";
import { deleteAssignment, myAssignments } from "./assignments";
import { useTestDatabase } from "./db/for-tests";
import { assignmentSubmissions, courseAssignments, courses, members, mentorProfiles, topics } from "./db/schema";
import { currentMember } from "./member";
import { NotAllowed, type Member } from "./permissions";
import { waitingFor } from "./waiting";
import { handIn, reviewWork, takeBackWork, waitingWork, workBy, workFor, workOn, workPerStep, workToTalkAbout } from "./work";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "student", isAdmin: false, ...more });
const [ana, budi] = [member("ana", { role: "mentor" }), member("budi", { role: "mentor" })];
const [wulan, tono, sari] = [member("wulan"), member("tono"), member("sari", { isAdmin: true })];
const no = (why: string) => ({ ok: false, why });
const yes = { ok: true };
let saves = 0;
const input = (more: object = {}) => ({ link: "example.org/cards", notes: "The wide one was hard.", revision: 0, save: `save-number-${++saves}`, by: "hand", ...more });
const said = (more: object = {}) => ({ state: "reviewed", feedback: "Good gaps.", revision: 1, save: `save-number-${++saves}`, by: "hand", ...more });
let db: Awaited<ReturnType<typeof useTestDatabase>>;
let topicId = 0;
beforeAll(async () => {
  db = await useTestDatabase();
  topicId = (await db.select().from(topics).limit(1))[0]!.id;
}, 30_000);
/** Assignments 1 and 2 are in Ana's published course, 3 in her draft, 4 in Budi's course. Only Ana has a page as a mentor. */
beforeEach(async () => {
  await db.execute(sql`truncate members, courses restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan, tono, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values({ memberId: "ana", headline: "Developer", bio: "Me", timeZone: "UTC", open: true, meetingUrl: "https://meet.example.org/ana" });
  const course = (title: string, status: "published" | "draft", authorId: string) => ({ title, description: "x", level: "Beginner" as const, topicId, authorId, authorName: authorId, status, publishedAt: status === "published" ? new Date() : null });
  await db.insert(courses).values([course("Grid", "published", "ana"), course("Draft", "draft", "ana"), course("Git", "published", "budi")]);
  await db.insert(courseAssignments).values([[1, "Cards"], [1, "Page"], [2, "Later"], [3, "Repository"]].map(([courseId, title], position) => ({ courseId: Number(courseId), title: String(title), instructions: "Build it.", position })));
});
const stored = async (id = 1) => (await db.select().from(assignmentSubmissions).where(eq(assignmentSubmissions.id, id)))[0];
const suspend = () => db.update(mentorProfiles).set({ suspendedAt: new Date() }).where(eq(mentorProfiles.memberId, "ana"));
const titles = ({ work }: Awaited<ReturnType<typeof workBy>>) => work.map(({ assignment, student }) => `${assignment.title} of ${student.name}`);

describe("handing in", () => {
  test("its student and the author of the course see it, and nobody else", async () => {
    expect(await handIn(wulan, 1, input({ notes: " Hard.\r\nWhy? " }))).toEqual(yes);
    const one = await workOn(wulan, 1);
    expect(one).toEqual({
      id: 1, student: { id: "wulan", name: "wulan" }, link: "https://example.org/cards", notes: "Hard.\nWhy?", state: "submitted", handedInAt: expect.any(Date), feedback: null, reviewedAt: null, revision: 1,
      assignment: { id: 1, title: "Cards" }, course: { id: 1, title: "Grid", author: "ana", authorId: "ana", published: true }, answers: true, open: true,
    });
    expect((await workBy(wulan)).work).toEqual([one]);
    expect((await workFor(ana)).work).toEqual([one]);
    expect([(await workBy(tono)).total, (await workBy(sari)).total, (await workFor(budi)).total, await workOn(tono, 1), await workOn(sari, 1)]).toEqual([0, 0, 0, undefined, undefined]);
    for (const who of [undefined, wulan, sari]) await expect(workFor(who)).rejects.toThrow(NotAllowed);
  });

  test("a member has one for each assignment, also when many are sent at the same moment", async () => {
    const one = input();
    expect(await Promise.all([one, one, one].map((each) => handIn(wulan, 1, each)))).toEqual([yes, yes, yes]);
    const got = await Promise.all([1, 2, 3].map(() => handIn(tono, 1, input())));
    expect(got.filter(({ ok }) => ok)).toHaveLength(1);
    expect(got).toContainEqual(no("changed"));
    expect(await db.$count(assignmentSubmissions)).toBe(2);
  });

  test.each<[string, object]>([
    ["no link", { link: " " }],
    ["a word instead of a link", { link: "soon" }],
    ["a script for a link", { link: "javascript:alert(1)" }],
    ["a link with a password", { link: "https://me:secret@example.org" }],
    ["too long a link", { link: `https://example.org/${"a".repeat(limits.link)}` }],
    ["too much to say", { notes: "a".repeat(limits.workNotes + 1) }],
    ["no id of the save", { save: "short" }],
  ])("not with %s", async (_, wrong) => {
    expect(await handIn(wulan, 1, input(wrong))).toEqual(no("invalid"));
    expect(await db.$count(assignmentSubmissions)).toBe(0);
  });

  test("only for an assignment of a published course, whose author is a mentor and not suspended", async () => {
    expect([await handIn(wulan, 3, input()), await handIn(wulan, 99, input())]).toEqual([no("gone"), no("gone")]);
    await expect(handIn(ana, 1, input())).rejects.toThrow(NotAllowed);
    // Another mentor learns too, and Budi needs no page to look at work.
    expect([await handIn(budi, 1, input()), await handIn(ana, 4, input())]).toEqual([yes, yes]);
    await suspend();
    expect(await handIn(wulan, 1, input())).toEqual(no("closed"));
    await db.update(members).set({ role: "student" }).where(eq(members.id, "budi"));
    expect(await handIn(wulan, 4, input())).toEqual(no("closed"));
    await expect(handIn(member("nobody"), 1, input())).rejects.toThrow(NotAllowed);
    expect(await db.$count(assignmentSubmissions)).toBe(2);
  });
});

describe("the answer", () => {
  beforeEach(async () => {
    await handIn(wulan, 1, input());
  });

  test("the author of the course answers, and can change the answer", async () => {
    const first = said({ state: "needs_revision", feedback: " Try span 2.\r\nThen send it. " });
    expect([await reviewWork(ana, 1, first), await reviewWork(ana, 1, first)]).toEqual([yes, yes]);
    expect(await workOn(wulan, 1)).toMatchObject({ state: "needs_revision", feedback: "Try span 2.\nThen send it.", reviewedAt: expect.any(Date), revision: 2 });
    expect(await reviewWork(ana, 1, said({ revision: 2 }))).toEqual(yes);
    expect(await workOn(wulan, 1)).toMatchObject({ state: "reviewed", feedback: "Good gaps.", revision: 3 });
  });

  test.each<[string, object]>([["no words", { feedback: " \n" }], ["too many words", { feedback: "a".repeat(limits.workFeedback + 1) }], ["no state", { state: "" }], ["the state of what waits", { state: "submitted" }]])("not with %s", async (_, wrong) => {
    expect(await reviewWork(ana, 1, said(wrong))).toEqual(no("invalid"));
    expect(await stored()).toMatchObject({ state: "submitted", feedback: null });
  });

  test("nobody else answers, nor learns whether it is there", async () => {
    expect([await reviewWork(budi, 1, said()), await reviewWork(budi, 99, said()), await reviewWork(ana, 99, said())]).toEqual([no("gone"), no("gone"), no("gone")]);
    for (const who of [wulan, sari]) await expect(reviewWork(who, 1, said())).rejects.toThrow(NotAllowed);
    await suspend();
    await expect(reviewWork(ana, 1, said())).rejects.toThrow(NotAllowed);
    expect(await stored()).toMatchObject({ state: "submitted", feedback: null, revision: 1 });
  });

  test("an answer to what isn't there any more is refused, and so is work that didn't see the answer", async () => {
    expect(await handIn(wulan, 1, input({ link: "example.org/two", revision: 1 }))).toEqual(yes);
    expect(await reviewWork(ana, 1, said())).toEqual(no("changed"));
    expect(await reviewWork(ana, 1, said({ revision: 2 }))).toEqual(yes);
    expect(await handIn(wulan, 1, input({ link: "example.org/three", revision: 2 }))).toEqual(no("changed"));
    // A tab that still shows an empty form.
    expect(await handIn(wulan, 1, input())).toEqual(no("changed"));
    expect(await stored()).toMatchObject({ link: "https://example.org/two", state: "reviewed" });
  });

  test("handing in again waits again, and what was said before stays until there is something newer", async () => {
    await reviewWork(ana, 1, said({ state: "needs_revision" }));
    expect(await waitingWork(ana)).toBe(0);
    expect(await handIn(wulan, 1, input({ revision: 2 }))).toEqual(yes);
    expect(await workOn(wulan, 1)).toMatchObject({ state: "submitted", feedback: "Good gaps.", revision: 3 });
    expect(await waitingWork(ana)).toBe(1);
  });

  test("its student takes it back, with what was said about it", async () => {
    await handIn(tono, 1, input());
    await reviewWork(ana, 1, said());
    expect(await takeBackWork(sari, 1)).toEqual(no("gone"));
    expect(await takeBackWork(wulan, 1)).toEqual(yes);
    expect(await takeBackWork(wulan, 1)).toEqual(no("gone"));
    expect(titles(await workFor(ana))).toEqual(["Cards of tono"]);
    // Then they can start again.
    expect(await handIn(wulan, 1, input())).toEqual(yes);
  });
});

describe("the lists", () => {
  const put = async (assignmentId: number, studentId: string, hours: number, answered?: number) => {
    const ago = (many: number) => new Date(Date.now() - many * 3_600_000);
    await db.insert(assignmentSubmissions).values({ assignmentId, studentId, link: "https://example.org", handedInAt: ago(hours), revision: 1, ...(answered !== undefined && { state: "reviewed" as const, feedback: "Good", reviewedAt: ago(answered) }) });
  };

  test("a mentor sees who waits longest first, then what they answered last. A student sees what happened last", async () => {
    await put(1, "wulan", 1);
    await put(1, "tono", 9);
    await put(2, "tono", 20, 5);
    await put(2, "wulan", 30, 0);
    await put(4, "wulan", 2);
    expect(titles(await workFor(ana))).toEqual(["Cards of tono", "Cards of wulan", "Page of wulan", "Page of tono"]);
    expect(titles(await workBy(wulan))).toEqual(["Page of wulan", "Cards of wulan", "Repository of wulan"]);
    expect([await waitingWork(ana), await waitingWork(budi), await waitingWork(wulan)]).toEqual([2, 1, 0]);
    expect(await waitingFor(ana)).toEqual({ sessions: 0, questions: 0, work: 2 });
    expect((await myAssignments(ana, 1)).map(({ title, handedIn }) => [title, handedIn])).toEqual([["Cards", 2], ["Page", 2]]);
    // Nothing they do answers one while they are suspended, so nothing waits for them.
    await suspend();
    expect(await waitingWork(ana)).toBe(0);
  });

  test("long ones come in steps", async () => {
    await db.insert(members).values(Array.from({ length: workPerStep + 1 }, (_, n) => ({ id: `s${n}`, name: `s${n}`, email: `s${n}@example.com` })));
    for (let n = 0; n <= workPerStep; n++) await put(1, `s${n}`, n);
    const [first, second, beyond] = [await workFor(ana), await workFor(ana, 2), await workFor(ana, 9)];
    expect([first.work.length, first.total, first.steps, second.work.length, beyond.steps]).toEqual([workPerStep, workPerStep + 1, 1, workPerStep + 1, 2]);
    for (const steps of [0, -1, 1.5, Number.NaN]) expect((await workFor(ana, steps)).steps).toBe(1);
  });

  test("a student keeps theirs when the course isn't published any more, and it goes with the assignment", async () => {
    await put(1, "wulan", 1);
    await db.update(courses).set({ status: "unpublished" }).where(eq(courses.id, 1));
    expect((await workBy(wulan)).work).toMatchObject([{ course: { published: false }, answers: true, open: false }]);
    expect(await reviewWork(ana, 1, said())).toEqual(yes);
    expect(await handIn(wulan, 1, input({ revision: 2 }))).toEqual(no("gone"));
    expect(await deleteAssignment(ana, 1)).toEqual(yes);
    expect((await workBy(wulan)).total).toBe(0);
  });
});

test("only one's own work leads to a session about it, and only with its mentor", async () => {
  await handIn(wulan, 1, input());
  const about = { title: "Cards", link: "https://example.org/cards", course: 1 };
  expect(await workToTalkAbout(wulan, "ana", 1)).toEqual(about);
  expect([await workToTalkAbout(wulan, "budi", 1), await workToTalkAbout(tono, "ana", 1), await workToTalkAbout(wulan, "ana", 2), await workToTalkAbout(wulan, "ana", undefined)]).toEqual([undefined, undefined, undefined, undefined]);
  await db.update(mentorProfiles).set({ open: false });
  expect((await workOn(wulan, 1))!.open).toBe(false);
  await db.update(courses).set({ status: "unpublished" }).where(eq(courses.id, 1));
  expect(await workToTalkAbout(wulan, "ana", 1)).toBeUndefined();
});

test("the addresses answer in numbers, only to this site's own pages", async () => {
  type Route = (request: Request, props: { params: Promise<never> }) => Promise<Response>;
  const ask = async (route: unknown, part: object, body?: object, origin = "http://site.test") => (await (route as Route)(new Request("http://site.test/x", { method: "POST", headers: { origin }, body: body && JSON.stringify(body) }), { params: Promise.resolve(part) as Promise<never> })).status;
  const as = (who?: Member) => vi.mocked(currentMember).mockResolvedValue(who);
  as(undefined);
  expect([await ask(send, { assignment: "1" }, input()), await ask(remove, { assignment: "1" }), await ask(review, { work: "1" }, said())]).toEqual([401, 401, 401]);
  as(wulan);
  expect(await ask(send, { assignment: "1" }, input(), "http://other.test")).toBe(403);
  expect([await ask(send, { assignment: "x" }, input()), await ask(send, { assignment: "3" }, input()), await ask(remove, { assignment: "x" })]).toEqual([404, 404, 404]);
  expect([await ask(send, { assignment: "1" }, input()), await ask(send, { assignment: "1" }, input()), await ask(send, { assignment: "2" }, input({ link: "" }))]).toEqual([200, 409, 422]);
  expect(await ask(review, { work: "1" }, said())).toBe(403);
  as(ana);
  expect([await ask(send, { assignment: "1" }, input()), await ask(review, { work: "x" }, said()), await ask(review, { work: "1" }, said()), await ask(review, { work: "1" }, said())]).toEqual([403, 404, 200, 409]);
  as(wulan);
  expect([await ask(remove, { assignment: "1" }), await ask(remove, { assignment: "1" })]).toEqual([200, 404]);
});
