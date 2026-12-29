import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { PUT } from "../app/api/mentorship/bookings/[booking]/route";
import { limits } from "../limits";
import { mentorSlots } from "./availability";
import { answering, changeBooking, mentorSessions, sessionsPerStep, studentSessions, waitingRequests, wasAsked, type BookingChange } from "./booking-states";
import { createBooking } from "./bookings";
import { useTestDatabase } from "./db/for-tests";
import { chapters, courses, lessons, members, mentorAvailability, mentorProfiles, mentorshipBookings, studentProfiles, topics } from "./db/schema";
import { currentMember } from "./member";
import { NotAllowed, type Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "student", isAdmin: false, ...more });
const [ana, budi] = [member("ana", { role: "mentor" }), member("budi", { role: "mentor" })];
const [wulan, tono, sari] = [member("wulan"), member("tono"), member("sari", { isAdmin: true })];

/** A Monday. Ana has time that day from 12:00 to 14:00. */
const now = new Date("2027-01-04T00:00Z");
const at = (time: string, day = 4) => new Date(`2027-01-${String(day).padStart(2, "0")}T${time}Z`);
const no = (why: string) => ({ ok: false, why });
const link = "https://meet.example.org/ana";

let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
  vi.useFakeTimers({ toFake: ["Date"], now });
}, 30_000);
afterAll(() => void vi.useRealTimers());
beforeEach(async () => {
  vi.setSystemTime(now);
  await db.execute(sql`truncate members, courses, mentor_profiles, mentor_availability, mentorship_bookings restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan, tono, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values([ana, budi].map(({ id }) => ({ memberId: id, headline: "Developer", bio: "Me", timeZone: "UTC", noticeHours: 1, daysAhead: 14, open: true, meetingUrl: link })));
  await db.insert(mentorAvailability).values({ mentorId: "ana", day: 0, from: 12 * 60, to: 14 * 60 });
});

type Row = typeof mentorshipBookings.$inferSelect;
const put = async (startsAt = at("12:00"), more: Partial<typeof mentorshipBookings.$inferInsert> = {}) =>
  (await db.insert(mentorshipBookings).values({ mentorId: "ana", studentId: "wulan", startsAt, endsAt: new Date(+startsAt + 1_800_000), purpose: "Mine", ...more }).returning())[0]!;
const stored = async (id: number) => (await db.select().from(mentorshipBookings).where(eq(mentorshipBookings.id, id)))[0]!;

const parts = { confirmed: { link, note: "" }, declined: { note: "" }, cancelled: { reason: "I'm ill" }, completed: {}, missed: {}, agreed: {}, noted: { notes: "Name the areas first." } };
const input = (to: BookingChange["to"], more: object = {}) => ({ to, revision: 0, save: `save-of-${to}`, by: "hand", ...parts[to], ...more });
const change = (who: Member, { id }: Row, to: BookingChange["to"], more?: object) => changeBooking(who, id, input(to, more));

describe("changing a session", () => {
  test("a mentor confirms it, with a link and a note, and the student sees both", async () => {
    const row = await put();
    expect(await change(ana, row, "confirmed", { link: " meet.example.org/room ", note: " Bring your\r\ncode \n" })).toEqual({ ok: true });
    expect(await stored(row.id)).toMatchObject({ status: "confirmed", meetingUrl: "https://meet.example.org/room", mentorNote: "Bring your\ncode", revision: 1, updatedAt: now, purpose: "Mine", cancelledBy: null });
    const { ahead } = await studentSessions(wulan);
    expect(ahead.sessions).toEqual([expect.objectContaining({ status: "confirmed", link: "https://meet.example.org/room", note: "Bring your\ncode", mentor: { id: "ana", name: "ana" }, shown: true })]);
  });

  test("declining and cancelling free the time at once, and say why", async () => {
    const free = async () => (await mentorSlots("ana", { to: at("23:00") }))!.map(({ startsAt }) => startsAt.toISOString().slice(11, 16));
    const first = await put();
    expect(await free()).toEqual(["12:45", "13:30"]);
    expect(await change(ana, first, "declined", { note: "Not my topic" })).toEqual({ ok: true });
    expect(await stored(first.id)).toMatchObject({ status: "declined", mentorNote: "Not my topic", cancelledBy: null });
    expect(await free()).toEqual(["12:00", "12:45", "13:30"]);

    const again = await createBooking(tono, { mentor: "ana", startsAt: at("12:00").toISOString(), endsAt: at("12:30").toISOString(), purpose: "Me too" });
    expect(again).toMatchObject({ ok: true });
    expect(await free()).toEqual(["12:45", "13:30"]);
    const { id } = again as { id: number };
    expect(await changeBooking(ana, id, input("confirmed"))).toEqual({ ok: true });
    expect(await changeBooking(tono, id, input("cancelled", { revision: 1, reason: " I'm ill " }))).toEqual({ ok: true });
    expect(await stored(id)).toMatchObject({ status: "cancelled", cancelReason: "I'm ill", cancelledBy: "tono", revision: 2 });
    expect(await free()).toEqual(["12:00", "12:45", "13:30"]);
  });

  // Every state, before it starts, while it runs and after it, and where each of the two can bring it.
  test.each([
    ["pending", "11:59", ["confirmed", "declined", "cancelled"], ["cancelled"]],
    ["pending", "12:00", [], []],
    ["pending", "12:31", [], []],
    ["confirmed", "11:59", ["cancelled"], ["cancelled"]],
    ["confirmed", "12:00", ["cancelled", "completed", "noted"], ["cancelled"]],
    ["confirmed", "12:29", ["cancelled", "completed", "noted"], ["cancelled"]],
    ["confirmed", "12:30", ["completed", "missed", "noted"], []],
    ["declined", "11:59", [], []],
    ["cancelled", "11:59", [], []],
    ["completed", "12:40", ["noted"], []],
  ] as const)("%s at %s: the mentor can make it %j, and the student %j", async (status, time, mentorCan, studentCan) => {
    vi.setSystemTime(at(time));
    for (const [who, can] of [[ana, mentorCan], [wulan, studentCan]] as const) {
      const done: string[] = [];
      for (const to of ["confirmed", "declined", "cancelled", "completed", "missed", "noted"] as const) {
        const row = await put(undefined, { status });
        const got = await change(who, row, to).catch((error: unknown) => error);
        if (got instanceof NotAllowed) expect([who, to]).not.toEqual([ana, to]);
        else if ((got as { ok: boolean }).ok) done.push(to);
        else expect(got).toEqual(no("changed"));
        if (!done.includes(to)) expect(await stored(row.id)).toEqual(row);
        await db.delete(mentorshipBookings);
      }
      expect(done).toEqual(can);
    }
  });

  // The same, with a time that the mentor picked: the student's yes or no comes next.
  test.each([
    ["pending", "11:59", ["cancelled"], ["agreed", "cancelled"]],
    ["pending", "12:00", [], []],
    ["confirmed", "11:59", ["cancelled"], ["cancelled"]],
    ["cancelled", "11:59", [], []],
  ] as const)("%s at %s, moved by the mentor: the mentor can make it %j, and the student %j", async (status, time, mentorCan, studentCan) => {
    vi.setSystemTime(at(time));
    for (const [who, can] of [[ana, mentorCan], [wulan, studentCan]] as const) {
      const done: string[] = [];
      for (const to of ["agreed", "confirmed", "declined", "cancelled", "completed"] as const) {
        const row = await put(undefined, { status, movedBy: "ana" });
        const got = await change(who, row, to).catch(() => no("not-allowed"));
        if (got.ok) done.push(to);
        else expect(await stored(row.id)).toEqual(row);
        await db.delete(mentorshipBookings);
      }
      expect(done).toEqual(can);
    }
  });

  test("the notes of a call are for its two people, stay plain text, and leave its state as it is", async () => {
    vi.setSystemTime(at("13:00"));
    const row = await put(undefined, { status: "completed" });
    expect(await change(ana, row, "noted", { notes: " <b>First</b>\r\nname the areas \n" })).toEqual({ ok: true });
    expect(await stored(row.id)).toMatchObject({ status: "completed", notes: "<b>First</b>\nname the areas", revision: 1 });
    for (const list of [await studentSessions(wulan), await mentorSessions(ana)]) expect(list.past.sessions).toEqual([expect.objectContaining({ notes: "<b>First</b>\nname the areas" })]);
    for (const who of [tono, budi, sari]) {
      expect(await change(who, row, "noted", { revision: 1 })).toEqual(no("gone"));
      expect((await studentSessions(who)).past.total + (await mentorSessions(who)).past.total).toBe(0);
    }
    // From a page that shows what was there before.
    expect(await change(ana, row, "noted", { save: "from-another-tab" })).toEqual(no("changed"));
    expect(await change(ana, row, "noted", { revision: 1, notes: "a".repeat(limits.sessionNotes + 1) })).toEqual(no("invalid"));
    expect(await change(ana, row, "noted", { revision: 1, notes: " \n", save: "to-take-them-away" })).toEqual({ ok: true });
    expect((await stored(row.id)).notes).toBe("");
  });

  test("notes that were written before it was completed stay", async () => {
    vi.setSystemTime(at("12:20"));
    const row = await put(undefined, { status: "confirmed" });
    expect(await change(ana, row, "noted")).toEqual({ ok: true });
    expect(await change(ana, row, "completed", { revision: 1 })).toEqual({ ok: true });
    expect(await stored(row.id)).toMatchObject({ status: "completed", notes: "Name the areas first." });
    vi.setSystemTime(at("13:00"));
    const missed = await put(at("12:45"), { status: "confirmed", missedAt: at("13:00") });
    expect(await change(ana, missed, "noted")).toEqual(no("changed"));
  });

  test("one that was marked as missed can still be marked as completed, and then not as missed any more", async () => {
    vi.setSystemTime(at("13:00"));
    const row = await put(undefined, { status: "confirmed" });
    expect(await change(ana, row, "missed")).toEqual({ ok: true });
    // For a version from before this it is a confirmed one that is over.
    expect(await stored(row.id)).toMatchObject({ status: "confirmed", missedAt: at("13:00"), revision: 1 });
    expect((await studentSessions(wulan)).past.sessions).toEqual([expect.objectContaining({ missedAt: at("13:00") })]);
    expect(await change(ana, row, "missed", { revision: 1, save: "a-second-one" })).toEqual(no("changed"));
    await expect(change(wulan, row, "completed", { revision: 1 })).rejects.toThrow(NotAllowed);
    expect(await change(ana, row, "completed", { revision: 1 })).toEqual({ ok: true });
    expect(await stored(row.id)).toMatchObject({ status: "completed", missedAt: null });
    expect(await change(ana, row, "missed", { revision: 2, save: "a-third-one" })).toEqual(no("changed"));
  });

  test("a student can't confirm, decline or complete, also not what waits", async () => {
    const row = await put();
    for (const to of ["confirmed", "declined", "completed", "missed", "noted"] as const) await expect(change(wulan, row, to)).rejects.toThrow(NotAllowed);
    expect(await stored(row.id)).toEqual(row);
  });

  test("for everyone else it isn't there, also for an admin and another mentor", async () => {
    const row = await put();
    for (const who of [tono, budi, sari]) for (const to of ["confirmed", "declined", "cancelled", "completed"] as const) expect(await change(who, row, to)).toEqual(no("gone"));
    expect(await changeBooking(ana, row.id + 1, input("declined"))).toEqual(no("gone"));
    expect(await stored(row.id)).toEqual(row);
  });

  test("the same change twice is fine, and one from an old page changes nothing", async () => {
    const row = await put();
    expect(await change(ana, row, "confirmed")).toEqual({ ok: true });
    expect(await change(ana, row, "confirmed")).toEqual({ ok: true });
    expect(await stored(row.id)).toMatchObject({ revision: 1 });
    expect(await change(wulan, row, "cancelled")).toEqual(no("changed"));
    expect(await change(ana, row, "confirmed", { save: "another-save", link: "https://meet.example.org/other" })).toEqual(no("changed"));
    expect(await stored(row.id)).toMatchObject({ status: "confirmed", meetingUrl: link });
    // An answer that got lost is only fine for whoever may ask.
    expect(await change(tono, row, "confirmed")).toEqual(no("gone"));
  });

  test("of two changes at once one wins", async () => {
    const row = await put();
    const got = await Promise.all([change(ana, row, "confirmed"), change(wulan, row, "cancelled")]);
    expect(got).toEqual([{ ok: true }, no("changed")]);
  });

  test.each([
    ["suspended", () => db.update(mentorProfiles).set({ suspendedAt: now })],
    ["not a mentor any more", () => db.update(members).set({ role: "student" })],
  ])("a mentor who is %s can't confirm, but can decline and cancel", async (_, take) => {
    const [first, second] = [await put(), await put(at("12:45"))];
    await take();
    await expect(change(ana, first, "confirmed")).rejects.toThrow(NotAllowed);
    expect((await studentSessions(wulan)).ahead.sessions.map(({ shown }) => shown)).toEqual([false, false]);
    expect(await change(ana, first, "declined")).toEqual({ ok: true });
    expect(await change(ana, second, "cancelled")).toEqual({ ok: true });
  });

  test.each([
    ["nothing", undefined],
    ["a state nobody can bring it to", { ...input("confirmed"), to: "pending" }],
    ["no revision", { ...input("declined"), revision: undefined }],
    ["no link", input("confirmed", { link: " " })],
    ["something that isn't a link", input("confirmed", { link: "javascript:alert(1)" })],
    ["too long a link", input("confirmed", { link: `https://meet.example.org/${"a".repeat(limits.link)}` })],
    ["too long a note", input("declined", { note: "a".repeat(limits.sessionNote + 1) })],
    ["no reason", input("cancelled", { reason: " \u200b\n" })],
    ["too long a reason", input("cancelled", { reason: "a".repeat(limits.sessionNote + 1) })],
  ])("%s is refused as invalid", async (_, sent) => {
    const row = await put();
    expect(await changeBooking(ana, row.id, sent)).toEqual(no("invalid"));
    expect(await stored(row.id)).toEqual(row);
  });
});

describe("the lists", () => {
  const ids = ({ sessions }: { sessions: { id: number }[] }) => sessions.map(({ id }) => id);

  test("what waits comes first, then what is confirmed, and what is over or called off the latest first", async () => {
    vi.setSystemTime(at("12:10"));
    const rows = [
      await put(at("12:00"), { status: "confirmed", meetingUrl: link }),
      await put(at("13:00", 5)),
      await put(at("13:00", 7), { studentId: "tono" }),
      await put(at("11:00")),
      await put(at("10:00"), { status: "confirmed", meetingUrl: link }),
      await put(at("13:00", 6), { status: "declined", meetingUrl: link }),
      await put(at("13:00", 8), { mentorId: "budi" }),
    ].map(({ id }) => id);
    const [running, next, ofTono, late, over, declined, ofBudi] = rows;
    const mine = await mentorSessions(ana);
    expect([ids(mine.ahead), ids(mine.past)]).toEqual([[next, ofTono, running], [declined, late, over]]);
    const asked = await studentSessions(wulan);
    expect([ids(asked.ahead), ids(asked.past)]).toEqual([[next, ofBudi, running], [declined, late, over]]);
    // The link goes with a confirmed session only.
    expect(mine.past.sessions.map((session) => session.link)).toEqual(["", "", link]);
    expect([await waitingRequests(ana), await waitingRequests(budi), await waitingRequests(wulan)]).toEqual([2, 1, 0]);
    expect([await wasAsked(ana), await wasAsked(wulan)]).toEqual([true, false]);
    for (const who of [sari, tono]) expect(ids((await mentorSessions(who)).ahead)).toEqual([]);
  });

  test("a course and the lesson of it show while everyone can read them", async () => {
    const [topic] = await db.select().from(topics).limit(1);
    const [course] = await db.insert(courses).values({ title: "Grid", description: "x", level: "Beginner", topicId: topic!.id, authorId: "ana", authorName: "ana", status: "published", publishedAt: now }).returning();
    const [chapter] = await db.insert(chapters).values({ courseId: course!.id, title: "One", position: 0 }).returning();
    const [lesson] = await db.insert(lessons).values({ chapterId: chapter!.id, title: "Areas", position: 0, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Read me" }] }] } }).returning();
    await put(undefined, { courseId: course!.id, lessonId: lesson!.id });
    const about = async () => (({ course, lesson }) => ({ course: course?.title, lesson: lesson?.title }))((await studentSessions(wulan)).ahead.sessions[0]!);
    expect((await mentorSessions(ana)).ahead.sessions[0]).toMatchObject({ course: { id: course!.id, title: "Grid" }, lesson: { id: lesson!.id, title: "Areas" } });
    await db.update(lessons).set({ body: { type: "doc", content: [] }, empty: true });
    expect(await about()).toEqual({ course: "Grid", lesson: undefined });
    await db.update(lessons).set({ empty: false });
    await db.update(courses).set({ status: "unpublished", title: "A secret" });
    expect(await about()).toEqual({ course: undefined, lesson: undefined });
  });

  test(`${sessionsPerStep} at a time, each list by itself`, async () => {
    const day = (number: number) => new Date(+now - number * 86_400_000);
    await db.insert(mentorshipBookings).values(Array.from({ length: sessionsPerStep + 1 }, (_, at) => ({ mentorId: "ana", studentId: "wulan", startsAt: day(at + 1), endsAt: new Date(+day(at + 1) + 1), purpose: "Mine", status: "completed" as const })));
    await put();
    const first = await mentorSessions(ana);
    expect([first.past.sessions.length, first.past.total, first.past.steps, first.ahead.total]).toEqual([sessionsPerStep, sessionsPerStep + 1, 1, 1]);
    for (const past of [2, 9]) expect((await mentorSessions(ana, { past })).past).toMatchObject({ steps: 2, sessions: { length: sessionsPerStep + 1 } });
    for (const past of [NaN, 0, -1, 1.5]) expect((await mentorSessions(ana, { past })).past.steps).toBe(1);
  });

  test("what a mentor needs to answer", async () => {
    expect(await answering(ana)).toEqual({ timeZone: "UTC", link, open: true, suspended: false, confirms: true });
    expect(await answering({ ...ana, role: "student" })).toMatchObject({ confirms: false });
    await db.update(mentorProfiles).set({ suspendedAt: now });
    expect(await answering(ana)).toMatchObject({ suspended: true, confirms: false });
    expect(await answering(wulan)).toBeUndefined();
  });
});

test("the address: members only, from this site only, and each answer has its status", async () => {
  const { id } = await put();
  const send = async (who: Member | undefined, to: BookingChange["to"], { booking = String(id), origin = "http://site.test" } = {}) => {
    vi.mocked(currentMember).mockResolvedValue(who);
    return (await PUT(new Request("http://site.test/", { method: "PUT", headers: { origin }, body: JSON.stringify(input(to)) }), { params: Promise.resolve({ booking }) })).status;
  };
  expect(await send(undefined, "confirmed")).toBe(401);
  expect(await send(ana, "confirmed", { origin: "http://other.test" })).toBe(403);
  expect(await send(wulan, "confirmed")).toBe(403);
  expect(await send(tono, "cancelled")).toBe(404);
  expect(await send(ana, "confirmed", { booking: "abc" })).toBe(404);
  expect(await send(ana, "confirmed")).toBe(200);
  expect(await send(ana, "declined")).toBe(409);
});

test("who the student is, is told to their mentor only, and not after a session that came to nothing", async () => {
  const about = { roleNow: "CS student", goals: "A first job", github: "https://github.com/wulan", linkedin: "", portfolio: "" };
  await db.insert(studentProfiles).values([{ memberId: "wulan", ...about, wantsMail: false }, { memberId: "ana", roleNow: "Mentor's own" }]);
  await put(at("12:00"));
  await put(at("12:00", 5), { status: "confirmed" });
  await put(at("12:00", 1), { status: "completed" });
  await put(at("12:00", 6), { status: "declined" });
  await put(at("12:00", 7), { status: "cancelled" });
  await put(at("13:00"), { studentId: "tono" });
  const seen = async (list: ReturnType<typeof mentorSessions>) => Object.values(await list).flatMap(({ sessions }) => sessions.map((session) => [session.student.id, session.status, session.about]));
  const ofAna = await seen(mentorSessions(ana));
  expect(ofAna).toHaveLength(6);
  // Nothing more than this: not whether they want mail, and no address.
  expect(ofAna).toEqual(expect.arrayContaining([["wulan", "pending", about], ["wulan", "confirmed", about], ["wulan", "completed", about], ["wulan", "declined", null], ["wulan", "cancelled", null], ["tono", "pending", null]]));
  expect(JSON.stringify(await mentorSessions(ana))).not.toContain("example.com");
  expect((await seen(studentSessions(wulan))).map(([, , own]) => own)).toEqual([null, null, null, null, null]);
  expect(await seen(mentorSessions(budi))).toEqual([]);
});
