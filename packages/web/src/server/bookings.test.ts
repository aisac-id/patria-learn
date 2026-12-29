import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "../app/api/mentorship/bookings/[booking]/calendar.ics/route";
import { POST } from "../app/api/mentorship/bookings/route";
import { limits } from "../limits";
import { mentorSlots } from "./availability";
import { askingFor, createBooking, sessionForCalendar } from "./bookings";
import { askedInside, useTestDatabase } from "./db/for-tests";
import { chapters, courses, lessons, members, mentorAvailability, mentorProfiles, mentorshipBookings, topics } from "./db/schema";
import { currentMember } from "./member";
import { NotAllowed, type Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "student", isAdmin: false, ...more });
const [ana, budi] = [member("ana", { role: "mentor" }), member("budi", { role: "mentor" })];
const [wulan, tono, sari] = [member("wulan"), member("tono"), member("sari", { isAdmin: true })];

/** A Monday. Ana and Budi have time that day from 12:00 to 14:00: free at 12:00, 12:45 and 13:30. The same the Monday after. */
const now = new Date("2027-01-04T00:00Z");
const at = (time: string, day = 4) => new Date(`2027-01-${String(day).padStart(2, "0")}T${time}Z`);
const later = (moment: Date, minutes = 30) => new Date(+moment + minutes * 60_000);
const asks = (startsAt: Date, more: object = {}) => ({ mentor: "ana", startsAt: startsAt.toISOString(), endsAt: later(startsAt).toISOString(), purpose: "My grid", course: null, ...more });
const no = (why: string) => ({ ok: false, why });

let db: Awaited<ReturnType<typeof useTestDatabase>>;
let published: number;
/** Lessons: of that course, one of it without words yet, of the draft, and of Budi's course. */
let lesson: { shown: number; empty: number; draft: number; budis: number };
let draft: number;
beforeAll(async () => {
  db = await useTestDatabase();
  vi.useFakeTimers({ toFake: ["Date"], now });
}, 30_000);
afterAll(() => void vi.useRealTimers());
beforeEach(async () => {
  vi.setSystemTime(now);
  await db.execute(sql`truncate members, courses, mentor_profiles, mentor_availability, mentorship_bookings restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan, tono, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values(
    [ana, budi].map(({ id }) => ({ memberId: id, headline: "Developer", bio: "Me", timeZone: "UTC", noticeHours: 1, daysAhead: 14, open: true, meetingUrl: `https://meet.example.org/${id}`, bookingNote: "Send a link" })),
  );
  await db.insert(mentorAvailability).values([ana, budi].map(({ id }) => ({ mentorId: id, day: 0, from: 12 * 60, to: 14 * 60 })));
  const [topic] = await db.select().from(topics).limit(1);
  const course = { description: "x", level: "Beginner" as const, topicId: topic!.id, authorId: "ana", authorName: "ana" };
  [published, draft] = (
    await db
      .insert(courses)
      .values([
        { ...course, title: "Grid", status: "published", publishedAt: now },
        { ...course, title: "Secret", status: "draft" },
        { ...course, title: "Budi's", authorId: "budi", status: "published", publishedAt: now },
      ])
      .returning({ id: courses.id })
  ).map(({ id }) => id) as [number, number];
  const parts = await db.insert(chapters).values([published, draft, published + 2].map((courseId) => ({ courseId, title: "One", position: 0 }))).returning();
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Read me" }] }] };
  const [shown, empty, ofDraft, ofBudi] = await db
    .insert(lessons)
    .values([{ chapterId: parts[0]!.id, body }, { chapterId: parts[0]!.id, body: { type: "doc", content: [] }, empty: true }, { chapterId: parts[1]!.id, body }, { chapterId: parts[2]!.id, body }].map((one, position) => ({ title: "Flexbox", position, ...one })))
    .returning();
  lesson = { shown: shown!.id, empty: empty!.id, draft: ofDraft!.id, budis: ofBudi!.id };
});
const all = () => db.select().from(mentorshipBookings).orderBy(mentorshipBookings.id);
const free = async (id = "ana") => (await mentorSlots(id))?.map(({ startsAt }) => startsAt.toISOString().slice(8, 16));
/** A booking as it is stored, without asking whether it may be. */
const put = async (startsAt: Date, more: Partial<typeof mentorshipBookings.$inferInsert> = {}) =>
  (await db.insert(mentorshipBookings).values({ mentorId: "ana", studentId: "tono", startsAt, endsAt: later(startsAt), purpose: "Mine", ...more }).returning())[0]!;

describe("asking", () => {
  test("a request is stored as it was asked, waits, and takes its time from the free ones", async () => {
    expect(await free()).toEqual(["04T12:00", "04T12:45", "04T13:30", "11T12:00", "11T12:45", "11T13:30"]);
    expect(await createBooking(wulan, asks(at("12:45"), { purpose: "  My grid\r\n\r\n\r\nIt breaks  ", course: published }))).toEqual({ ok: true, id: 1 });
    expect(await all()).toEqual([
      expect.objectContaining({ mentorId: "ana", studentId: "wulan", courseId: published, startsAt: at("12:45"), endsAt: at("13:15"), purpose: "My grid\n\nIt breaks", status: "pending", meetingUrl: "", mentorNote: "", cancelReason: "", cancelledBy: null, revision: 0 }),
    ]);
    expect(await free()).toEqual(["04T12:00", "04T13:30", "11T12:00", "11T12:45", "11T13:30"]);
    expect(await free("budi")).toHaveLength(6);
  });

  test("the same request again books nothing new, and a different one at that time is refused", async () => {
    const first = asks(at("12:00"), { course: published });
    expect([await createBooking(wulan, first), await createBooking(wulan, first), await createBooking(wulan, { ...first, purpose: " My grid " })]).toEqual([1, 1, 1].map((id) => ({ ok: true, id })));
    expect(await createBooking(wulan, { ...first, purpose: "Something else" })).toEqual(no("own-session"));
    expect(await createBooking(wulan, { ...first, course: null })).toEqual(no("own-session"));
    expect(await all()).toHaveLength(1);
  });

  test("of two who ask for the same time, the second is told that it is taken", async () => {
    const got = await Promise.all([createBooking(wulan, asks(at("12:00"))), createBooking(tono, asks(at("12:00")))]);
    expect(got).toEqual([{ ok: true, id: 1 }, no("slot-taken")]);
    expect(await all()).toHaveLength(1);
  });

  test("both rows are locked, the student's first, and only then is anything counted or stored", async () => {
    const asked = await askedInside(db, () => createBooking(wulan, asks(at("12:00"))));
    const order = [/from "members".* for no key update/, /from "mentor_profiles".* for update of "mentor_profiles"/, /from "mentor_availability"/, /from "mentorship_bookings".*"ends_at" > /, /insert into "mentorship_bookings"/];
    const found = order.map((part) => asked.findLastIndex((text) => part.test(text)));
    expect(found).not.toContain(-1);
    expect(found).toEqual([...found].sort((a, b) => a - b));
    expect(asked[0]).toMatch(order[0]!);
  });

  test("a mentor can ask another mentor, but nobody themselves", async () => {
    expect(await createBooking(budi, asks(at("12:00")))).toMatchObject({ ok: true });
    expect(await createBooking(ana, asks(at("12:45")))).toEqual(no("self-booking"));
  });

  test.each([
    ["not a free time", () => asks(at("12:10"))],
    ["over already", () => asks(at("12:00", 1))],
    ["sooner than the shortest notice", () => asks(at("12:00")), at("11:01")],
    ["further ahead than the mentor allows", () => asks(at("12:00", 25))],
    ["on another day", () => asks(at("12:00", 5))],
    ["longer than a session", () => asks(at("12:00"), { endsAt: at("13:00").toISOString() })],
    ["shorter than a session", () => asks(at("12:00"), { endsAt: at("12:10").toISOString() })],
    ["ending before it starts", () => asks(at("12:45"), { endsAt: at("12:15").toISOString() })],
  ])("a time that is %s is refused", async (_, input, clock = now) => {
    vi.setSystemTime(clock);
    expect(await createBooking(wulan, input())).toEqual(no("slot-taken"));
    expect(await all()).toEqual([]);
  });

  test("a booking from before the mentor changed the pause or the length counts too", async () => {
    await put(at("12:10"));
    await db.update(mentorProfiles).set({ pauseMinutes: 0, sessionMinutes: 60 }).where(eq(mentorProfiles.memberId, "ana"));
    expect((await free())?.slice(0, 2)).toEqual(["04T13:00", "11T12:00"]);
    expect(await createBooking(wulan, asks(at("12:00"), { endsAt: at("13:00").toISOString() }))).toEqual(no("slot-taken"));
  });

  test("a request that nobody answered before it started holds nothing any more", async () => {
    const waited = await put(at("12:20"));
    await db.update(mentorProfiles).set({ pauseMinutes: 60 }).where(eq(mentorProfiles.memberId, "ana"));
    vi.setSystemTime(at("12:21"));
    expect((await free())![0]).toBe("04T13:30");
    await db.update(mentorshipBookings).set({ status: "confirmed" }).where(eq(mentorshipBookings.id, waited.id));
    expect((await free())![0]).toBe("11T12:00");
  });

  test.each([
    ["nothing at all", undefined],
    ["no purpose", { purpose: " \u200b\n " }],
    ["too long a purpose", { purpose: "a".repeat(limits.purpose + 1) }],
    ["a time without its zone", { startsAt: "2027-01-04T12:00:00" }],
    ["no mentor that can be one", { mentor: "ana'--" }],
    ["a course that can't be one", { course: 0 }],
  ])("%s is refused as invalid", async (_, more) => {
    expect(await createBooking(wulan, more && asks(at("12:00"), more))).toEqual(no("invalid"));
  });

  test("the course has to be a published one of this mentor", async () => {
    for (const course of [draft, published + 2, 999]) expect(await createBooking(wulan, asks(at("12:00"), { course }))).toEqual(no("invalid"));
    expect(await all()).toEqual([]);
  });
});

describe("about a lesson", () => {
  test("it is stored with its course, and the same request without it is another one", async () => {
    const first = asks(at("12:00"), { course: published, lesson: lesson.shown });
    expect([await createBooking(wulan, first), await createBooking(wulan, first)]).toEqual([1, 1].map((id) => ({ ok: true, id })));
    expect(await all()).toEqual([expect.objectContaining({ courseId: published, lessonId: lesson.shown })]);
    expect(await createBooking(wulan, { ...first, lesson: null })).toEqual(no("own-session"));
  });

  test("it has to be one that readers see, in the course that is named, by this mentor", async () => {
    for (const asked of [{ course: null }, { course: published, lesson: lesson.empty }, { course: published, lesson: lesson.budis }, { course: published, lesson: 999 }, { course: published, lesson: 0 }, { course: draft, lesson: lesson.draft }, { course: published + 2, lesson: lesson.budis }, { course: published + 2 }])
      expect(await createBooking(wulan, asks(at("12:00"), { lesson: lesson.shown, ...asked })), JSON.stringify(asked)).toEqual(no("invalid"));
    expect(await all()).toEqual([]);
  });

  test("the booking stays when the lesson is deleted", async () => {
    await createBooking(wulan, asks(at("12:00"), { course: published, lesson: lesson.shown }));
    await db.delete(lessons).where(eq(lessons.id, lesson.shown));
    expect(await all()).toEqual([expect.objectContaining({ courseId: published, lessonId: null })]);
  });
});

describe("the most a mentor takes", () => {
  const most = (perDay: number | null, perWeek: number | null) => db.update(mentorProfiles).set({ perDay, perWeek }).where(eq(mentorProfiles.memberId, "ana"));

  test("in a day: the next one is refused, and its times are gone, until one is declined or cancelled", async () => {
    await most(1, null);
    expect((await createBooking(wulan, asks(at("12:00")))).ok).toBe(true);
    expect(await free()).toEqual(["11T12:00", "11T12:45", "11T13:30"]);
    expect(await createBooking(tono, asks(at("12:45")))).toEqual(no("slot-taken"));
    // Another mentor's day isn't touched.
    expect(await free("budi")).toHaveLength(6);
    for (const status of ["declined", "cancelled"] as const) {
      await db.update(mentorshipBookings).set({ status });
      expect((await free())!.slice(0, 3)).toEqual(["04T12:00", "04T12:45", "04T13:30"]);
    }
    expect((await createBooking(tono, asks(at("12:45")))).ok).toBe(true);
  });

  test("in a week: what is over since Monday counts too, whether it is marked as completed or not", async () => {
    await most(null, 2);
    // Ana also has time on Friday.
    await db.insert(mentorAvailability).values({ mentorId: "ana", day: 4, from: 12 * 60, to: 12 * 60 + 30 });
    const [first, second] = [await put(at("12:00"), { status: "confirmed" }), await put(at("12:45"), { status: "completed" })];
    vi.setSystemTime(at("09:00", 7));
    expect((await free())![0]).toBe("11T12:00");
    expect(await createBooking(wulan, asks(at("12:00", 8)))).toEqual(no("slot-taken"));
    // One that nobody answered didn't take place.
    await db.update(mentorshipBookings).set({ status: "pending" }).where(eq(mentorshipBookings.id, first.id));
    expect((await free())![0]).toBe("08T12:00");
    await db.update(mentorshipBookings).set({ status: "confirmed" }).where(eq(mentorshipBookings.id, first.id));
    await db.delete(mentorshipBookings).where(eq(mentorshipBookings.id, second.id));
    expect((await createBooking(wulan, asks(at("12:00", 8)))).ok).toBe(true);
  });
});

describe("whose page can't be booked", () => {
  test.each([
    ["closed", { open: false }, "closed"],
    ["suspended", { suspendedAt: now }, "gone"],
  ])("a mentor who is %s", async (_, change, why) => {
    await db.update(mentorProfiles).set(change).where(eq(mentorProfiles.memberId, "ana"));
    expect(await createBooking(wulan, asks(at("12:00")))).toEqual(no(why));
  });

  test("someone who isn't a mentor any more, never made a page, or isn't there", async () => {
    await db.update(members).set({ role: "student" }).where(eq(members.id, "ana"));
    for (const mentor of ["ana", "tono", "nobody"]) expect(await createBooking(wulan, asks(at("12:00"), { mentor }))).toEqual(no("gone"));
    expect(await askingFor(wulan, "ana")).toBeUndefined();
  });

  test("an account that was deleted meanwhile books nothing", async () => {
    await expect(createBooking(member("gone"), asks(at("12:00")))).rejects.toThrow(NotAllowed);
  });
});

describe("what one student can hold", () => {
  test("not two sessions that overlap, also with two mentors, but two that touch", async () => {
    await put(at("12:15"), { mentorId: "budi", studentId: "wulan", status: "confirmed" });
    expect(await createBooking(wulan, asks(at("12:00")))).toEqual(no("own-session"));
    expect(await createBooking(wulan, asks(at("12:45")))).toMatchObject({ ok: true });
  });

  test(`${limits.bookingsAhead} at most, and only those ahead count`, async () => {
    await put(at("12:00"), { studentId: "wulan" });
    await put(at("12:45", 11), { studentId: "wulan", status: "confirmed" });
    for (const status of ["declined", "cancelled", "completed"] as const) await put(at("13:30", 11), { studentId: "wulan", status });
    expect((await askingFor(wulan, "ana"))!.full).toBe(false);
    await put(at("12:00", 11), { mentorId: "budi", studentId: "wulan" });
    expect(await createBooking(wulan, asks(at("13:30", 11)))).toEqual(no("too-many"));
    expect((await askingFor(wulan, "ana"))!.full).toBe(true);
    // The first one is over, and nobody answered it.
    vi.setSystemTime(at("12:01"));
    expect((await askingFor(wulan, "ana"))!.full).toBe(false);
    expect(await createBooking(wulan, asks(at("13:30", 11)))).toMatchObject({ ok: true });
  });
});

describe("the database itself", () => {
  const constraint = (work: PromiseLike<unknown>) => Promise.resolve(work).then(() => "stored", (error: { cause?: { constraint?: string } }) => error.cause?.constraint);

  test("refuses a second booking that holds a part of the same time, and only that", async () => {
    await put(at("12:00"));
    expect(await constraint(put(at("12:29"), { studentId: "wulan" }))).toBe("mentorship_bookings_no_overlap");
    expect(await constraint(put(at("11:31"), { studentId: "wulan", status: "confirmed" }))).toBe("mentorship_bookings_no_overlap");
    expect(await constraint(put(at("12:30"), { studentId: "wulan" }))).toBe("stored");
    expect(await constraint(put(at("12:00"), { mentorId: "budi" }))).toBe("stored");
    for (const status of ["declined", "cancelled", "completed"] as const) expect(await constraint(put(at("12:00"), { status }))).toBe("stored");
  });

  test("refuses a booking with oneself, one that ends before it starts, and a state we don't know", async () => {
    expect(await constraint(put(at("12:00"), { studentId: "ana" }))).toBe("mentorship_bookings_two_people");
    expect(await constraint(put(at("12:00"), { endsAt: at("12:00") }))).toBe("mentorship_bookings_range");
    expect(await constraint(put(at("12:00"), { status: "maybe" as "pending" }))).toBe("mentorship_bookings_status");
  });

  test("a mistake in the server becomes the same answer: the time is taken", async () => {
    // Nobody can confirm it any more, so the server counts it as over. The database still holds its time.
    await put(at("12:00"));
    await db.update(mentorshipBookings).set({ startsAt: at("00:00"), endsAt: at("12:30") });
    expect(await createBooking(wulan, asks(at("12:00")))).toEqual(no("slot-taken"));
  });

  test("a course that is deleted leaves the booking, and an account takes it along", async () => {
    await createBooking(wulan, asks(at("12:00"), { course: published }));
    await db.delete(courses).where(eq(courses.id, published));
    expect((await all())[0]).toMatchObject({ courseId: null });
    await db.delete(courses);
    await db.delete(members).where(eq(members.id, "wulan"));
    expect(await all()).toEqual([]);
    await put(at("12:00"));
    await db.delete(members).where(eq(members.id, "ana"));
    expect(await all()).toEqual([]);
  });
});

describe("what a student sees on the mentor's page", () => {
  test("the mentor's note, their published courses, and only the sessions of these two that are still ahead", async () => {
    await put(at("12:00"), { studentId: "wulan", meetingUrl: "https://meet.example.org/early" });
    await put(at("12:45"), { studentId: "wulan", status: "confirmed", meetingUrl: "https://meet.example.org/room" });
    await put(at("13:30"), { studentId: "wulan", status: "declined" });
    await put(at("12:00", 11));
    await put(at("12:00", 11), { studentId: "wulan", mentorId: "budi" });
    expect(await askingFor(wulan, "ana")).toEqual({
      note: "Send a link",
      courses: [{ id: published, title: "Grid" }],
      sessions: [
        // The link only shows once the mentor confirmed.
        { id: 1, startsAt: at("12:00"), endsAt: at("12:30"), kind: null, purpose: "Mine", confirmed: false, asksYou: false, link: "" },
        { id: 2, startsAt: at("12:45"), endsAt: at("13:15"), kind: null, purpose: "Mine", confirmed: true, asksYou: false, link: "https://meet.example.org/room" },
      ],
      full: true,
    });
    // One that nobody answered in time goes. A confirmed one shows until it is over.
    vi.setSystemTime(at("12:01"));
    expect((await askingFor(wulan, "ana"))!.sessions.map(({ id }) => id)).toEqual([2]);
    vi.setSystemTime(at("13:00"));
    expect((await askingFor(wulan, "ana"))!.sessions.map(({ id }) => id)).toEqual([2]);
    vi.setSystemTime(at("13:15"));
    expect((await askingFor(wulan, "ana"))!.sessions).toEqual([]);
  });
});

describe("the addresses", () => {
  const post = (body: unknown, origin = "http://site.test") => POST(new Request("http://site.test/api/mentorship/bookings", { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
  const file = (booking: string | number) => GET(new Request("http://site.test/"), { params: Promise.resolve({ booking: String(booking) }) });
  const as = (who: Member | undefined) => vi.mocked(currentMember).mockResolvedValue(who);

  test("booking is for members, from this site only", async () => {
    as(undefined);
    expect((await post(asks(at("12:00")))).status).toBe(401);
    as(wulan);
    expect((await post(asks(at("12:00")), "http://other.test")).status).toBe(403);
    const made = await post(asks(at("12:00")));
    expect([made.status, await made.json()]).toEqual([200, { ok: true, id: 1 }]);
    as(tono);
    const second = await post(asks(at("12:00")));
    expect([second.status, await second.json()]).toEqual([409, no("slot-taken")]);
    as(ana);
    expect((await post(asks(at("12:45")))).status).toBe(422);
  });

  test("the calendar file of a confirmed session is for its two people, and a 404 for anyone else", async () => {
    const { id } = await put(at("12:00"), { studentId: "wulan", status: "confirmed", meetingUrl: "https://meet.example.org/room" });
    for (const who of [wulan, ana]) {
      as(who);
      const got = await file(id);
      expect([got.status, got.headers.get("content-type"), got.headers.get("content-disposition"), got.headers.get("cache-control")]).toEqual([200, "text/calendar; charset=utf-8", `attachment; filename="session-${id}.ics"`, "no-store"]);
      const text = await got.text();
      expect(text).toContain("DTSTART:20270104T120000Z\r\nDTEND:20270104T123000Z\r\n");
      expect(text).toContain(`UID:session-${id}@site.test\r\n`);
      expect(text).toContain("URL:https://meet.example.org/room\r\n");
      expect(text).not.toContain("example.com");
    }
    for (const who of [tono, budi, sari, undefined]) {
      as(who);
      expect((await file(id)).status).toBe(404);
    }
    as(wulan);
    for (const other of [id + 1, "abc", "0", "99999999999"]) expect((await file(other)).status).toBe(404);
  });

  test.each(["pending", "declined", "cancelled", "completed"] as const)("a session that is %s has no calendar file", async (status) => {
    const { id } = await put(at("12:00"), { studentId: "wulan", status });
    expect(await sessionForCalendar(wulan, id)).toBeUndefined();
    expect(await sessionForCalendar(ana, id)).toBeUndefined();
  });
});
