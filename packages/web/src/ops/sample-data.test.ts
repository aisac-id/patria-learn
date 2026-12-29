import { eq, isNull } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, expect, test } from "vitest";
import { adminCourses, allTopics, pausedMembers, waitingApplications } from "../server/admin";
import { listPublished, notesOf, savedBy, startedBy } from "../server/courses";
import { useTestDatabase } from "../server/db/for-tests";
import { accounts, lessons, memberInterests, members, savedCourses } from "../server/db/schema";
import { mentorSlots, myHours } from "../server/availability";
import { mentorSessions, studentSessions } from "../server/booking-states";
import { recommendedFor, upcomingOf } from "../server/learning-hub";
import { askingFor, sessionForCalendar } from "../server/bookings";
import { publicMentor } from "../server/mentors";
import { myGroupSessions, seatsOf, upcomingGroupSessions } from "../server/group-sessions";
import { assignmentsOf } from "../server/assignments";
import { questionsFor } from "../server/questions";
import { savedMentorsOf } from "../server/saved-mentors";
import { workFor } from "../server/work";
import { reviewsOf } from "../server/reviews";
import { myCourses } from "../server/writing";
import { clockAt, dateAt, knownZone } from "../time-zone";

const file = readFileSync(join(import.meta.dirname, "../../sample-data.sql"), "utf8");
const rina = { id: "sample-rina", name: "Rina", image: null, role: "mentor" as const, isAdmin: false };
const sari = { id: "sample-sari", name: "Admin Sari", image: null, role: "student" as const, isAdmin: true };

let database: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  database = await useTestDatabase();
  await database.$client.exec(`BEGIN; ${file}; COMMIT;`);
}, 60_000);

test("the made-up members can sign in with the practice server", async () => {
  expect((await database.select().from(accounts)).map((each) => [each.accountId, each.memberId]).sort()).toEqual([
    ["practice-dimas", "sample-dimas"],
    ["practice-rina", "sample-rina"],
    ["practice-sari", "sample-sari"],
    ["practice-wulan", "sample-wulan"],
  ]);
  expect((await database.select().from(members)).every((member) => member.email.endsWith("@example.com"))).toBe(true);
});

test("whoever wrote a course is a mentor. Wulan, Nanda and the admin are students", async () => {
  const all = await database.select().from(members);
  expect(all.filter((member) => member.role === "student").map((member) => member.name).sort()).toEqual(["Admin Sari", "Nanda", "Wulan"]);
  expect(all.filter((member) => member.role === "mentor").length).toBeGreaterThan(10);
});

test("Wulan waits for an answer", async () => {
  expect((await waitingApplications(sari)).applications.map((one) => one.name)).toEqual(["Wulan"]);
});

test("three mentors have a page, with a time zone and topics that exist, and Dimas has none", async () => {
  const ids = (await database.select().from(members).where(eq(members.role, "mentor"))).map((member) => member.id);
  const pages = (await Promise.all(ids.map((id) => publicMentor(id)))).filter((page) => page !== undefined);
  expect(pages.map((page) => [page.name, page.open, knownZone(page.timeZone), page.topics.length]).sort()).toEqual([["Bayu", false, "Asia/Jakarta", 1], ["Rina", true, "Asia/Jakarta", 2], ["Sekar", true, "Asia/Makassar", 1]]);
});

test("Rina and Sekar have free times on every kind of day, and Bayu is closed", async () => {
  const [ofRina, ofSekar, ofBayu] = (await Promise.all(["sample-rina", "sample-sekar", "sample-bayu"].map((id) => mentorSlots(id)))) as [object[], object[], object[]];
  expect(ofRina.length).toBeGreaterThan(20);
  expect(ofSekar.length).toBeGreaterThan(20);
  expect(ofBayu).toEqual([]);
  const { hours } = (await myHours(rina))!;
  expect(hours.week.map((day) => day.length)).toEqual([1, 0, 1, 0, 0, 2, 0]);
  expect(hours.days.map(({ ranges }) => ranges)).toEqual([[], [{ from: 600, to: 720 }]]);
});

test("Wulan asked for a session with Rina, about a course of hers, has one with Sekar, and had three", async () => {
  const wulan = { id: "sample-wulan", name: "Wulan", image: null, role: "student" as const, isAdmin: false };
  const [withRina, withSekar] = await Promise.all(["sample-rina", "sample-sekar"].map(async (id) => (await askingFor(wulan, id))!));
  expect([withRina, withSekar].map((asking) => [asking!.full, ...asking!.sessions.map(({ confirmed, link }) => [confirmed, link])])).toEqual([[false, [false, ""]], [false, [true, "https://meet.example.org/sekar"]]]);
  expect(await sessionForCalendar(wulan, withSekar!.sessions[0]!.id)).toMatchObject({ mentor: "Sekar", student: "Wulan" });
  const mine = await studentSessions(wulan);
  expect(mine.ahead.sessions.map(({ course, lesson }) => [course?.title, lesson?.title])).toEqual([["Responsive layouts with CSS Grid", expect.any(String)], [undefined, undefined]]);
  expect(mine.past.sessions.map(({ mentor, status, reason }) => [mentor.name, status, reason])).toEqual([["Sekar", "cancelled", "I was ill that day."], ["Rina", "confirmed", ""], ["Rina", "completed", ""]]);
  // Each is on a day and at an hour that its mentor gives.
  const said = (zone: string, moment: Date) => `${new Date(dateAt(zone, +moment)).getUTCDay()} ${clockAt(zone, +moment)}`;
  expect([said("Asia/Jakarta", withRina!.sessions[0]!.startsAt), said("Asia/Makassar", withSekar!.sessions[0]!.startsAt)]).toEqual(["1 19:00", "2 08:00"]);
});

test("Wulan saved a mentor who is open and one who isn't", async () => {
  const mine = await savedMentorsOf({ id: "sample-wulan", name: "Wulan", image: null, role: "student", isAdmin: false });
  expect(mine.map(({ name, open, courseCount }) => [name, open, courseCount > 0])).toEqual([["Sekar", true, true], ["Bayu", false, true]]);
});

test("Wulan says who she is, and only her mentors read it", async () => {
  const [ofRina, ofWulan] = await Promise.all([mentorSessions(rina), studentSessions({ id: "sample-wulan", name: "Wulan", image: null, role: "student", isAdmin: false })]);
  expect(ofRina.ahead.sessions[0]!.about).toMatchObject({ roleNow: "Frontend developer at a small web shop", github: "https://github.example/wulan", linkedin: "" });
  expect(ofWulan.ahead.sessions[0]!.about).toBeNull();
});

test("Wulan wrote a review of the one that took place, and everyone reads it", async () => {
  expect(await reviewsOf("sample-rina")).toMatchObject({ completed: 1, total: 1, reviews: [{ name: "Wulan", tags: ["Clear explanation", "Well prepared"] }] });
});

test("Rina answered one question under a lesson, and one still waits", async () => {
  const { questions } = await questionsFor(rina);
  expect(questions.map(({ asker, course, answeredAt }) => [asker.name, course.title, answeredAt !== null])).toEqual([["Wulan", "Responsive layouts with CSS Grid", false], ["Nanda", "Responsive layouts with CSS Grid", true]]);
});

test("Rina and Sekar have a session for many ahead, and Wulan has a seat in one", async () => {
  expect((await upcomingGroupSessions()).sessions.map(({ title, mentor, topic, course, going, capacity }) => [title, mentor.name, topic?.name, course?.title, going, capacity])).toEqual([
    ["Turn a drawing into a grid", "Rina", "Frontend", "Responsive layouts with CSS Grid", 2, 20],
    ["Look at one portfolio together", "Sekar", "Design", undefined, 1, 1],
  ]);
  expect((await seatsOf({ id: "sample-wulan", name: "Wulan", image: null, role: "student", isAdmin: false })).map(({ title }) => title)).toEqual(["Turn a drawing into a grid"]);
  expect((await myGroupSessions(rina)).sessions.map(({ title, status, names }) => [title, status, names])).toEqual([["Turn a drawing into a grid", "scheduled", ["Nanda", "Wulan"]], ["Questions about CSS", "cancelled", []]]);
});

test("Nanda missed two sessions, so they can't ask for one now, and an admin sees that", async () => {
  expect(await pausedMembers(sari)).toEqual([{ id: "sample-nanda", name: "Nanda", missed: 2, until: expect.any(Date) }]);
});

test("Wulan saved two courses that can be read, and one that can't", async () => {
  expect((await savedBy("sample-wulan")).courses.map((course) => [course.title, course.finished, course.next?.number])).toEqual([["Figma auto layout", 2, 3], ["Responsive layouts with CSS Grid", 0, 1]]);
  expect((await notesOf("sample-wulan")).notes.map((note) => [note.lesson.title, note.text.split("\n")[0], note.bookmarkedAt !== null])).toEqual([["Hug, fill and fixed", "", true], ["Padding and spacing", "Padding is inside the frame, spacing is between the children.", false]]);
  expect(await database.$count(savedCourses)).toBe(3);
  expect(await database.$count(memberInterests)).toBe(2);
  expect(await database.$count(members, isNull(members.onboardedAt))).toBe(0);
});

test("Wulan's page of learning has something in every part", async () => {
  const wulan = { id: "sample-wulan", name: "Wulan", image: null, role: "student", isAdmin: false } as const;
  expect((await startedBy(wulan.id)).map(({ title }) => title)).toEqual(["Figma auto layout"]);
  expect((await upcomingOf(wulan)).length).toBeGreaterThan(0);
  const { courses: list, mentors, from } = await recommendedFor(wulan);
  expect(from).toBe("topics");
  expect(list.map(({ topic }) => topic.name).filter((name) => name !== "Frontend" && name !== "Backend")).toEqual([]);
  expect([list.length, mentors.length > 0]).toEqual([4, true]);
});

test("the catalog's numbers are what the page tests count on, without Intro to Git", async () => {
  expect((await listPublished()).total).toBe(29);
  expect((await allTopics(sari)).find((topic) => topic.name === "Other")?.courses).toBe(13);
});

test("Rina has a course in every state, and one with an empty lesson", async () => {
  const mine = await myCourses(rina);
  const states = mine.map((course) => (course.takenOff ? "taken off" : course.status));
  expect([...new Set(states)].sort()).toEqual(["draft", "published", "taken off", "unpublished"]);
  expect(mine[0]!.title).toBe("Animation with CSS");
  expect((await database.select().from(lessons).where(eq(lessons.empty, true))).map((lesson) => lesson.title).sort()).toEqual(["Easing", "The last word"]);
});

test("the admin sees what was taken off", async () => {
  expect((await adminCourses(sari, "published")).courses[0]!.title).toBe("Responsive layouts with CSS Grid");
  expect((await adminCourses(sari, "taken-off")).courses.map((course) => course.title)).toEqual(["Learn all of CSS in one hour", "Win every argument online", "Get rich with spreadsheets"]);
});

test("Rina's course has something to build after its first chapter and at its end", async () => {
  const grid = (await myCourses(rina)).find(({ title }) => title === "Responsive layouts with CSS Grid")!;
  expect((await assignmentsOf(grid.id)).map(({ title, chapter }) => [title, chapter?.title])).toEqual([["A page of cards", "The grid"], ["A layout without media queries", undefined]]);
});

test("Nanda's work waits for Rina, and Wulan has something to change", async () => {
  expect((await workFor(rina)).work.map(({ student, state, feedback, open }) => [student.name, state, feedback !== null, open])).toEqual([["Nanda", "submitted", false, true], ["Wulan", "needs_revision", true, true]]);
});
