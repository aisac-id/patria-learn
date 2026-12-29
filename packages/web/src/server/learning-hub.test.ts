import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { onboard } from "./onboarding";
import { savedBy, startedBy, startedShown } from "./courses";
import { useTestDatabase } from "./db/for-tests";
import { chapters, courses, finishedLessons, groupSessionRsvps, groupSessions, lessons, members, mentorProfiles, mentorshipBookings, mentorTopics, savedCourses, savedMentors, topics } from "./db/schema";
import { recommendedFor, recommendedShown, upcomingOf, upcomingShown } from "./learning-hub";
import type { Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));

const member = (id: string): Member => ({ id, name: id, image: null, role: "student", isAdmin: false });
const [wulan, tono] = [member("wulan"), member("tono")];
const [backend, design, english] = [1, 2, 3];
const day = (number: number) => new Date(Date.UTC(2027, 0, number));
const now = new Date("2027-01-11T00:00Z");
const hour = 3_600_000;
let db: Awaited<ReturnType<typeof useTestDatabase>>;
/** A course with two lessons that readers see, and one that is empty. Gives its number and those of its lessons. */
async function course(title: string, topicId: number, publishedAt: number, more: Partial<typeof courses.$inferInsert> = {}) {
  const [made] = await db.insert(courses).values({ title, topicId, level: "Beginner", authorName: "Dimas", status: "published", publishedAt: day(publishedAt), ...more }).returning({ id: courses.id });
  const [chapter] = await db.insert(chapters).values({ courseId: made!.id, title: "Start", position: 0 }).returning({ id: chapters.id });
  const inside = await db.insert(lessons).values([false, false, true].map((empty, position) => ({ chapterId: chapter!.id, title: `${title} ${position}`, position, empty, body: {} }))).returning({ id: lessons.id });
  return { id: made!.id, lessons: inside.map(({ id }) => id) };
}
const mentor = async (id: string, topicIds: number[], more: Partial<typeof mentorProfiles.$inferInsert> = {}) => {
  await db.insert(members).values({ id, name: id, email: `${id}@example.com`, role: "mentor" });
  await db.insert(mentorProfiles).values({ memberId: id, headline: `I am ${id}`, bio: "Me", timeZone: "UTC", open: true, meetingUrl: `https://meet.example.org/${id}`, ...more });
  if (topicIds.length) await db.insert(mentorTopics).values(topicIds.map((topicId) => ({ mentorId: id, topicId })));
};
const finish = (memberId: string, ids: number[], at = 5) => db.insert(finishedLessons).values(ids.map((lessonId) => ({ memberId, lessonId, finishedAt: day(at) })));
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
beforeEach(async () => {
  await db.execute(sql`truncate members, topics, courses, chapters, lessons, mentor_profiles, group_sessions, mentorship_bookings restart identity cascade`);
  await db.insert(topics).values(["Backend", "Design", "English"].map((name, position) => ({ name, position })));
  await db.insert(members).values([wulan, tono].map(({ id, name }) => ({ id, name, email: `${id}@example.com` })));
});

describe("what a member is in the middle of", () => {
  test("is a course with a finished lesson and one that isn't, the last read first. The rest is only saved", async () => {
    const [begun, untouched, done, removed, off] = [await course("Begun", backend, 1), await course("Untouched", backend, 1), await course("Done", backend, 1), await course("Removed", backend, 1), await course("Off", backend, 1)];
    await db.insert(savedCourses).values([begun, untouched, done, off].map(({ id }, at) => ({ memberId: "wulan", courseId: id, createdAt: day(1 + at) })));
    await finish("wulan", [begun.lessons[0]!, ...done.lessons.slice(0, 2), removed.lessons[0]!, off.lessons[0]!]);
    await finish("tono", [untouched.lessons[0]!]);
    await db.update(courses).set({ status: "unpublished" }).where(eq(courses.id, off.id));
    const started = await startedBy("wulan");
    expect(started).toMatchObject([{ title: "Begun", finished: 1, lessonCount: 2, next: { number: 2, title: "Begun 1" } }]);
    expect(await savedBy("wulan", 1, started.map(({ id }) => id))).toMatchObject({ found: 2, courses: [{ title: "Done" }, { title: "Untouched" }] });
    expect(await startedBy("tono")).toEqual([]);
  });

  test("is only a few courses, and the others stay among the saved ones", async () => {
    for (let at = 0; at <= startedShown; at++) {
      const one = await course(`Course ${at}`, backend, 1);
      await db.insert(savedCourses).values({ memberId: "wulan", courseId: one.id, createdAt: day(1) });
      await finish("wulan", [one.lessons[0]!], 2 + at);
    }
    const started = await startedBy("wulan");
    expect(started.map(({ title }) => title)).toEqual(["Course 3", "Course 2", "Course 1"]);
    expect(await savedBy("wulan", 1, started.map(({ id }) => id))).toMatchObject({ found: 1, courses: [{ title: "Course 0", finished: 1 }] });
  });
});

describe("upcomingOf", () => {
  const booked = (at: number, more: Partial<typeof mentorshipBookings.$inferInsert> = {}) =>
    db.insert(mentorshipBookings).values({ mentorId: "rina", studentId: "wulan", startsAt: new Date(+now + at * hour), endsAt: new Date(+now + (at + 1) * hour), purpose: `In ${at}`, status: "confirmed", meetingUrl: "https://meet.example.org/one", ...more });
  const group = async (at: number, seat: string | undefined, more: Partial<typeof groupSessions.$inferInsert> = {}) => {
    const [made] = await db.insert(groupSessions).values({ mentorId: "rina", title: `Group in ${at}`, description: "Bring one.", startsAt: new Date(+now + at * hour), endsAt: new Date(+now + (at + 1) * hour), capacity: 5, meetingUrl: "https://meet.example.org/many", ...more }).returning({ id: groupSessions.id });
    if (seat) await db.insert(groupSessionRsvps).values({ sessionId: made!.id, memberId: seat });
  };
  const seen = async (who = wulan) => (await upcomingOf(who, now)).map((each) => [each.group ? each.session.title : each.session.purpose, each.link]);
  beforeEach(() => mentor("rina", []));

  test("has booked sessions and seats together, by when they start, with the call only where there is one", async () => {
    await booked(30);
    await booked(10, { status: "pending", meetingUrl: "" });
    await group(20, "wulan");
    await group(5, "tono");
    await group(6, undefined);
    expect(await seen()).toEqual([["In 10", ""], ["Group in 20", "https://meet.example.org/many"], ["In 30", "https://meet.example.org/one"]]);
    expect(await seen(tono)).toEqual([["Group in 5", "https://meet.example.org/many"]]);
    // Whom others book sees that on My mentorship.
    expect(await seen(member("rina"))).toEqual([]);
  });

  test("leaves out what is over or called off, and has no more than a few", async () => {
    await booked(-2);
    await booked(-20, { status: "pending" });
    await booked(3, { status: "cancelled" });
    await booked(4, { status: "declined" });
    await group(5, "wulan", { status: "cancelled" });
    await group(-3, "wulan");
    expect(await seen()).toEqual([]);
    for (const at of [40, 30, 20]) await booked(at);
    await group(10, "wulan");
    expect(upcomingShown).toBe(3);
    expect((await seen()).map(([what]) => what)).toEqual(["Group in 10", "In 20", "In 30"]);
  });
});

describe("recommendedFor", () => {
  const seen = async (who = wulan) => {
    const { courses: list, mentors, from } = await recommendedFor(who);
    return { courses: list.map(({ title }) => title), mentors: mentors.map(({ id }) => id), from };
  };

  test("shows the newest to who picked no topics, and what fits as soon as they did", async () => {
    await course("Git", backend, 1);
    await course("Figma", design, 2);
    await course("Verbs", english, 3);
    await mentor("rina", [design, backend], { createdAt: day(1) });
    await mentor("budi", [english], { createdAt: day(2) });
    expect(await seen()).toEqual({ courses: ["Verbs", "Figma", "Git"], mentors: ["budi", "rina"], from: "newest" });
    await onboard(wulan, { topics: [design] });
    expect(await seen()).toEqual({ courses: ["Figma"], mentors: ["rina"], from: "topics" });
    await onboard(wulan, { topics: [backend, english] });
    expect(await seen()).toEqual({ courses: ["Verbs", "Git"], mentors: ["budi", "rina"], from: "topics" });
    expect((await seen(tono)).from).toBe("newest");
    expect((await recommendedFor(wulan)).mentors[0]).toEqual({ id: "budi", name: "budi", headline: "I am budi", open: true, topics: ["English"], courseCount: 0 });
  });

  test("leaves out what they saved, finished or wrote, and says when nothing is left in their topics", async () => {
    await onboard(wulan, { topics: [backend] });
    const [saved, finished, half] = [await course("Saved", backend, 1), await course("Finished", backend, 2), await course("Half", backend, 3)];
    await course("Own", backend, 4, { authorId: "wulan" });
    await course("Other", design, 5);
    await mentor("rina", [backend]);
    await db.insert(savedCourses).values({ memberId: "wulan", courseId: saved.id });
    await finish("wulan", [...finished.lessons.slice(0, 2), half.lessons[0]!]);
    await finish("tono", half.lessons.slice(0, 2));
    expect(await seen()).toEqual({ courses: ["Half"], mentors: ["rina"], from: "topics" });
    await finish("wulan", [half.lessons[1]!]);
    expect(await seen()).toEqual({ courses: [], mentors: ["rina"], from: "topics" });
    await db.insert(savedMentors).values({ memberId: "wulan", mentorId: "rina" });
    expect(await seen()).toEqual({ courses: ["Other"], mentors: [], from: "none-left" });
  });

  test("never has a course that can't be read, nor a mentor who is closed, suspended or isn't one any more", async () => {
    for (const status of ["draft", "unpublished"] as const) await course(status, backend, 1, { status });
    await db.insert(courses).values({ title: "Without lessons", topicId: backend, level: "Beginner", authorName: "Dimas", status: "published", publishedAt: day(1) });
    await mentor("closed", [backend], { open: false });
    await mentor("suspended", [backend], { suspendedAt: day(1) });
    await mentor("former", [backend]);
    await db.update(members).set({ role: "student" }).where(eq(members.id, "former"));
    expect(await seen()).toEqual({ courses: [], mentors: [], from: "newest" });
    await onboard(wulan, { topics: [backend] });
    expect(await seen()).toEqual({ courses: [], mentors: [], from: "none-left" });
  });

  test("shows a mentor neither their own courses nor themselves", async () => {
    await mentor("rina", [backend]);
    await course("Mine", backend, 1, { authorId: "rina" });
    expect(await seen(member("rina"))).toEqual({ courses: [], mentors: [], from: "newest" });
    expect(await seen()).toEqual({ courses: ["Mine"], mentors: ["rina"], from: "newest" });
  });

  test("has four of each at most", async () => {
    for (let at = 0; at < 6; at++) {
      await course(`Course ${at}`, backend, 1 + at);
      await mentor(`mentor-${at}`, [backend], { createdAt: day(1 + at) });
    }
    expect(recommendedShown).toBe(4);
    expect(await seen()).toMatchObject({ courses: ["Course 5", "Course 4", "Course 3", "Course 2"], mentors: ["mentor-5", "mentor-4", "mentor-3", "mentor-2"] });
  });
});
