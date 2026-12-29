import { eq, ne, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { useTestDatabase } from "../server/db/for-tests";
import { accounts, assignmentSubmissions, chapters, courseAssignments, courses, groupSessionRsvps, groupSessions, images, lessonQuestions, lessons, members, finishedLessons, lessonNotes, memberInterests, mentorApplications, mentorAvailability, mentorAvailabilityOverrides, mentorProfiles, mentorSessionTypes, mentorshipBookings, mentorshipReviews, savedCourses, savedMentors, sessions, studentProfiles, topics, verifications } from "../server/db/schema";
import { startTestStorage } from "../server/storage-for-tests";
import { forgetMember } from "./forget-member";

const store = vi.hoisted(() => ({ settings: {} as Record<string, string> }));
vi.mock("../server/settings", () => ({ settings: () => store.settings }));

let db: Awaited<ReturnType<typeof useTestDatabase>>;
let storage: Awaited<ReturnType<typeof startTestStorage>>;
beforeAll(async () => {
  storage = await startTestStorage();
  Object.assign(store.settings, storage.settings);
  db = await useTestDatabase();
  vi.spyOn(console, "error").mockImplementation(() => {});
}, 60_000);
afterAll(() => storage.stop());

const picture = (id: string, memberId: string) => ({ id, memberId, width: 1, height: 1, bytes: 1_500_000 });
const file = (id: string, memberId: string, kind: string, bytes: number) => ({ id, memberId, width: 0, height: 0, bytes, kind });
/** Files of both members. One is of a kind this version doesn't know. */
async function withFiles() {
  await db.insert(images).values([file("a3", "ana", "pdf", 2_000_000), file("a4", "ana", "docx", 400_000), file("a5", "ana", "zip", 60_000), file("b2", "budi", "csv", 7_000_000)]);
  for (const id of ["a3", "a4", "a5", "b2"]) storage.files.set(id, Buffer.from(id));
}

beforeEach(async () => {
  storage.reset();
  await db.execute(sql`truncate topics, courses, chapters, lessons, members, images, sessions, accounts, verifications restart identity cascade`);
  await db.insert(topics).values({ name: "Design", position: 10 });
  await db.insert(members).values([
    { id: "ana", name: "Ana", email: "ana@example.com" },
    { id: "budi", name: "Budi", email: "budi@example.com" },
  ]);
  for (const [memberId, status, title] of [["ana", "published", "Colour"], ["ana", "draft", "Type"], ["budi", "published", "Shape"]] as const) {
    const [course] = await db.insert(courses).values({ title, level: "Beginner", topicId: 1, authorId: memberId, authorName: memberId, status, publishedAt: status === "published" ? new Date() : null }).returning();
    const [chapter] = await db.insert(chapters).values({ courseId: course!.id, title: "One", position: 1 }).returning();
    await db.insert(lessons).values({ chapterId: chapter!.id, title: "First", position: 1, body: {} });
  }
  await db.insert(images).values([picture("a1", "ana"), picture("a2", "ana"), picture("b1", "budi")]);
  for (const id of ["a1", "a2", "b1"]) storage.files.set(id, Buffer.from(id));
  for (const id of ["ana", "budi"]) {
    await db.insert(sessions).values({ id, token: id, memberId: id, expiresAt: new Date("2030-01-01") });
    await db.insert(accounts).values({ id, accountId: id, providerId: "google", memberId: id });
  }
});

const everything = async () => ({
  members: (await db.select().from(members)).map((row) => row.id).sort(),
  courses: (await db.select().from(courses)).map((row) => row.title).sort(),
  chapters: (await db.select().from(chapters)).length,
  lessons: (await db.select().from(lessons)).length,
  images: (await db.select().from(images)).map((row) => row.id).sort(),
  sessions: (await db.select().from(sessions)).map((row) => row.id).sort(),
  accounts: (await db.select().from(accounts)).map((row) => row.id).sort(),
  files: [...storage.files.keys()].sort(),
});
const onlyBudi = { members: ["budi"], courses: ["Shape"], chapters: 1, lessons: 1, images: ["b1"], sessions: ["budi"], accounts: ["budi"], files: ["b1"] };

test("without --yes it shows what would go and deletes nothing", async () => {
  const before = await everything();
  const said = await forgetMember("Ana@Example.com");
  expect(said).toContain("Member: Ana <ana@example.com>");
  expect(said).toContain("- Colour (published)");
  expect(said).toContain("- Type (draft)");
  expect(said).toContain("Pictures: 2, 3.0 MB");
  expect(said).toContain("Files: 0, 0.0 MB");
  expect(said).toContain("Nothing was deleted");
  expect(said).toContain("up to 30 days");
  expect(await everything()).toEqual(before);
});

test("with --yes the member and all of theirs go, and nobody else's", async () => {
  const said = await forgetMember("ana@example.com", "--yes");
  expect(said).toContain("Deleted.");
  expect(said).toContain("up to 30 days");
  expect(await everything()).toEqual(onlyBudi);
  expect(await db.select().from(verifications)).toEqual([]);
});

test("an unknown address and a wrong option are refused", async () => {
  await expect(forgetMember("nobody@example.com", "--yes")).rejects.toThrow("No member has the address nobody@example.com");
  await expect(forgetMember("ana", "--yes")).rejects.toThrow("Run it as");
  await expect(forgetMember("ana@example.com", "-y")).rejects.toThrow("Run it as");
  expect((await everything()).members).toEqual(["ana", "budi"]);
});

test("files go after the rows, and running it again after a failure finishes it", async () => {
  let rowsWhenFirstFileWent: number | undefined;
  storage.when.on = async (method) => {
    if (method === "DELETE") rowsWhenFirstFileWent ??= (await db.select().from(images)).length;
  };
  storage.when.fail = "DELETE";
  await expect(forgetMember("ana@example.com", "--yes")).rejects.toThrow("Run the same command again");
  expect(rowsWhenFirstFileWent).toBe(1);
  expect(await everything()).toEqual({ ...onlyBudi, files: ["a1", "a2", "b1"] });

  delete storage.when.fail;
  expect(await forgetMember("ana@example.com")).toContain("Add --yes");
  expect(await forgetMember("ana@example.com", "--yes")).toContain("Finished");
  expect(await everything()).toEqual(onlyBudi);
  expect(await db.select().from(verifications)).toEqual([]);
  await expect(forgetMember("ana@example.com", "--yes")).rejects.toThrow("No member");
});

test("files are listed apart from pictures, and each member's own", async () => {
  await withFiles();
  const before = await everything();
  const said = await forgetMember("ana@example.com");
  expect(said.split("\n").filter((line) => /^(Pictures|Files):/.test(line))).toEqual(["Pictures: 2, 3.0 MB", "Files: 3, 2.5 MB"]);
  expect((await forgetMember("budi@example.com")).split("\n").filter((line) => /^(Pictures|Files):/.test(line))).toEqual(["Pictures: 1, 1.5 MB", "Files: 1, 7.0 MB"]);
  expect(await everything()).toEqual(before);
});

test("with --yes a member's files go too, rows and stored files, and nobody else's", async () => {
  await withFiles();
  const said = await forgetMember("ana@example.com", "--yes");
  expect(said).toContain("Files: 3, 2.5 MB");
  expect(said).toContain("Deleted.");
  expect(await everything()).toEqual({ ...onlyBudi, images: ["b1", "b2"], files: ["b1", "b2"] });
  expect(storage.asked.filter((one) => one.startsWith("DELETE")).sort()).toEqual(["DELETE a1", "DELETE a2", "DELETE a3", "DELETE a4", "DELETE a5"]);
  expect(await db.select().from(verifications)).toEqual([]);
});

test("a member with only files, one of them in a published lesson", async () => {
  await db.insert(members).values({ id: "cita", name: "Cita", email: "cita@example.com" });
  await db.insert(images).values([file("c1", "cita", "md", 1_000), file("c2", "cita", "txt", 149_000)]);
  for (const id of ["c1", "c2"]) storage.files.set(id, Buffer.from(id));
  const [course] = await db.insert(courses).values({ title: "Notes", level: "Beginner", topicId: 1, authorId: "cita", authorName: "Cita", status: "published", publishedAt: new Date() }).returning();
  const [chapter] = await db.insert(chapters).values({ courseId: course!.id, title: "One", position: 1 }).returning();
  await db.insert(lessons).values({ chapterId: chapter!.id, title: "First", position: 1, body: {}, images: ["c1"] });
  const said = await forgetMember("cita@example.com", "--yes");
  expect(said).toContain("Pictures: 0, 0.0 MB");
  expect(said).toContain("Files: 2, 0.1 MB");
  expect(await everything()).toMatchObject({ members: ["ana", "budi"], images: ["a1", "a2", "b1"], files: ["a1", "a2", "b1"] });
});

test("their applications go too, and one they answered as an admin stays without their name", async () => {
  const words = { headline: "Developer", bio: "I teach", expertise: "SQL" };
  const answered = { ...words, status: "declined" as const, reviewedAt: new Date() };
  await db.insert(mentorApplications).values([
    { ...answered, memberId: "ana", reviewedBy: "budi" },
    { ...words, memberId: "ana" },
    { ...answered, memberId: "budi", reviewedBy: "ana", reviewNote: "Tell us more" },
  ]);
  expect(await forgetMember("ana@example.com")).toContain("Applications to become a mentor: 2\nPage as a mentor: no");
  await db.insert(mentorProfiles).values(["ana", "budi"].map((memberId) => ({ memberId, headline: "Mentor", bio: "Me", timeZone: "UTC" })));
  expect(await forgetMember("ana@example.com")).toContain("Page as a mentor: yes\nHours as a mentor: 0 in a week, 0 days that differ");
  const hours = { from: 540, to: 600 };
  await db.insert(mentorAvailability).values(["ana", "ana", "budi"].map((mentorId, day) => ({ mentorId, day, ...hours })));
  // Two times on one day are one day.
  await db.insert(mentorAvailabilityOverrides).values(["ana", "ana", "budi"].map((mentorId) => ({ mentorId, date: "2027-01-14", available: true, ...hours })));
  expect(await forgetMember("ana@example.com")).toContain("Hours as a mentor: 2 in a week, 1 day that differs");
  await db.insert(mentorSessionTypes).values(["ana", "ana", "budi"].map((mentorId, position) => ({ mentorId, title: "Code review", minutes: 30, position })));
  expect(await forgetMember("ana@example.com")).toContain("What they offer as a mentor: 2");
  expect(await db.select().from(mentorApplications)).toHaveLength(3);
  expect(await forgetMember("ana@example.com", "--yes")).toContain("Deleted.");
  expect((await db.select().from(mentorProfiles)).map((page) => page.memberId)).toEqual(["budi"]);
  for (const table of [mentorAvailability, mentorAvailabilityOverrides]) expect((await db.select().from(table)).map((row) => row.mentorId)).toEqual(["budi"]);
  const left = await db.select().from(mentorApplications);
  expect(left.map(({ memberId, reviewedBy, reviewNote, status }) => [memberId, reviewedBy, reviewNote, status])).toEqual([["budi", null, "Tell us more", "declined"]]);
  expect(await everything()).toEqual(onlyBudi);
});

test("their sessions go too, from both sides, and nobody else's do", async () => {
  await db.insert(members).values({ id: "cita", name: "Cita", email: "cita@example.com" });
  const session = (mentorId: string, studentId: string, day: number) => ({ mentorId, studentId, startsAt: new Date(Date.UTC(2027, 0, day, 12)), endsAt: new Date(Date.UTC(2027, 0, day, 13)), purpose: "My grid" });
  await db.insert(mentorshipBookings).values([session("ana", "budi", 1), session("ana", "cita", 2), session("budi", "ana", 3), session("budi", "cita", 4)]);
  await db.insert(mentorshipReviews).values([{ bookingId: 1, mentorId: "ana", studentId: "budi" }, { bookingId: 2, mentorId: "ana", studentId: "cita" }, { bookingId: 3, mentorId: "budi", studentId: "ana" }, { bookingId: 4, mentorId: "budi", studentId: "cita" }].map((one) => ({ ...one, comment: "Good" })));
  expect(await forgetMember("ana@example.com")).toContain("Sessions: 1 as a student, 2 as a mentor\nReviews: 1 by them, 2 about them");
  await forgetMember("ana@example.com", "--yes");
  expect((await db.select().from(mentorshipBookings)).map(({ mentorId, studentId }) => [mentorId, studentId])).toEqual([["budi", "cita"]]);
  expect((await db.select().from(mentorshipReviews)).map(({ bookingId }) => bookingId)).toEqual([4]);
});

test("a member without courses or pictures", async () => {
  await db.insert(members).values({ id: "cita", name: "Cita", email: "cita@example.com" });
  const said = await forgetMember("cita@example.com", "--yes");
  expect(said).toContain("Courses: 0");
  expect(said).toContain("Pictures: 0, 0.0 MB");
  expect(said).toContain("Files: 0, 0.0 MB");
  expect((await everything()).members).toEqual(["ana", "budi"]);
});

test("what they saved, finished and noted goes too, and what others did stays", async () => {
  await db.insert(savedCourses).values((await db.select({ id: courses.id }).from(courses)).flatMap(({ id }) => ["ana", "budi"].map((memberId) => ({ memberId, courseId: id }))));
  const before = await db.$count(savedCourses, eq(savedCourses.memberId, "ana"));
  expect(before).toBeGreaterThan(0);
  const [lesson] = await db.select({ id: lessons.id }).from(lessons).innerJoin(chapters, eq(chapters.id, lessons.chapterId)).innerJoin(courses, eq(courses.id, chapters.courseId)).where(eq(courses.authorId, "budi"));
  await db.insert(finishedLessons).values(["ana", "budi"].map((memberId) => ({ memberId, lessonId: lesson!.id })));
  const [other] = await db.select({ id: lessons.id }).from(lessons).where(ne(lessons.id, lesson!.id));
  await db.insert(lessonNotes).values([...["ana", "budi"].map((memberId) => ({ memberId, lessonId: lesson!.id, text: `By ${memberId}` })), { memberId: "ana", lessonId: other!.id, text: "", bookmarkedAt: new Date() }]);
  await db.update(members).set({ timeZone: "Asia/Jakarta" }).where(eq(members.id, "ana"));
  const [topic] = await db.select({ id: topics.id }).from(topics);
  await db.insert(memberInterests).values(["ana", "budi"].map((memberId) => ({ memberId, topicId: topic!.id })));
  // Budi saved Ana too, who is gone after that.
  await db.insert(savedMentors).values([{ memberId: "ana", mentorId: "budi" }, { memberId: "budi", mentorId: "ana" }]);
  await db.insert(studentProfiles).values([{ memberId: "ana", goals: "A first job", wantsMail: false }, { memberId: "budi" }]);
  expect(await forgetMember("ana@example.com")).toContain(`Time zone: Asia/Jakarta\nTopics to learn about: 1\nAbout them as a student: yes\nMails about sessions: no\nSaved courses: ${before}\nSaved mentors: 1\nFinished lessons: 1\nNotes under lessons: 1\nBookmarks: 1`);
  await forgetMember("ana@example.com", "--yes");
  const left = await db.select().from(savedCourses);
  expect(left.length).toBeGreaterThan(0);
  expect(left.every((one) => one.memberId === "budi")).toBe(true);
  expect((await db.select().from(finishedLessons)).map((one) => one.memberId)).toEqual(["budi"]);
  expect((await db.select().from(memberInterests)).map((one) => one.memberId)).toEqual(["budi"]);
  expect((await db.select().from(studentProfiles)).map((one) => one.memberId)).toEqual(["budi"]);
  expect(await db.select().from(savedMentors)).toEqual([]);
  expect(await forgetMember("budi@example.com")).toContain("About them as a student: no\nMails about sessions: yes");
  expect((await db.select().from(lessonNotes)).map((one) => one.text)).toEqual(["By budi"]);
});

test("what they asked under lessons goes with them, and what others asked under other lessons stays", async () => {
  await db.insert(members).values({ id: "cita", name: "Cita", email: "cita@example.com" });
  const [course] = await db.insert(courses).values({ title: "Notes", level: "Beginner", topicId: 1, authorId: "budi", authorName: "Budi", status: "published", publishedAt: new Date() }).returning();
  const [chapter] = await db.insert(chapters).values({ courseId: course!.id, title: "One", position: 1 }).returning();
  const [lesson] = await db.insert(lessons).values({ chapterId: chapter!.id, title: "First", position: 1, body: {} }).returning();
  await db.insert(lessonQuestions).values(["ana", "cita"].map((askerId) => ({ lessonId: lesson!.id, askerId, text: "Why?" })));
  expect(await forgetMember("ana@example.com")).toContain("Questions under lessons: 1");
  await forgetMember("ana@example.com", "--yes");
  expect((await db.select().from(lessonQuestions)).map(({ askerId }) => askerId)).toEqual(["cita"]);
});

test("the work they handed in goes with them, and what others handed in for the same assignment stays", async () => {
  await db.insert(members).values({ id: "cita", name: "Cita", email: "cita@example.com" });
  const [course] = await db.insert(courses).values({ title: "Grid", level: "Beginner", topicId: 1, authorId: "budi", authorName: "Budi", status: "published", publishedAt: new Date() }).returning();
  const [assignment] = await db.insert(courseAssignments).values({ courseId: course!.id, title: "Cards", instructions: "Build one.", position: 0 }).returning();
  await db.insert(assignmentSubmissions).values(["ana", "cita"].map((studentId) => ({ assignmentId: assignment!.id, studentId, link: "https://example.org" })));
  expect(await forgetMember("ana@example.com")).toContain("Work handed in: 1");
  await forgetMember("ana@example.com", "--yes");
  expect((await db.select().from(assignmentSubmissions)).map(({ studentId }) => studentId)).toEqual(["cita"]);
  // The mentor's course goes with the mentor, and with it what was handed in for it.
  await forgetMember("budi@example.com", "--yes");
  expect(await db.select().from(assignmentSubmissions)).toEqual([]);
});

test("their group sessions and seats go with them, and those of others stay", async () => {
  await db.insert(members).values({ id: "cita", name: "Cita", email: "cita@example.com" });
  const session = { title: "x", description: "x", startsAt: new Date("2027-01-14T12:00Z"), endsAt: new Date("2027-01-14T13:00Z"), capacity: 5, meetingUrl: "https://meet.example.org" };
  await db.insert(groupSessions).values(["ana", "budi"].map((mentorId) => ({ ...session, mentorId })));
  await db.insert(groupSessionRsvps).values([[1, "budi"], [1, "cita"], [2, "ana"], [2, "cita"]].map(([sessionId, memberId]) => ({ sessionId: sessionId as number, memberId: memberId as string })));
  expect(await forgetMember("ana@example.com")).toContain("Group sessions: 1 as their mentor, 1 seat in those of others");
  await forgetMember("ana@example.com", "--yes");
  expect((await db.select().from(groupSessions)).map(({ mentorId }) => mentorId)).toEqual(["budi"]);
  expect((await db.select().from(groupSessionRsvps)).map(({ sessionId, memberId }) => [sessionId, memberId])).toEqual([[2, "cita"]]);
});
