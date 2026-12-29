import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { PUT } from "../app/api/mentorship/bookings/[booking]/time/route";
import { limits } from "../limits";
import { mentorSlots } from "./availability";
import { moveBooking, sessionToMove } from "./booking-moves";
import { changeBooking, mentorSessions, studentSessions, waitingMoves, waitingRequests } from "./booking-states";
import { askingFor, createBooking, sessionForCalendar } from "./bookings";
import { askedInside, useTestDatabase } from "./db/for-tests";
import { courses, members, mentorAvailability, mentorProfiles, mentorSessionTypes, mentorshipBookings, topics } from "./db/schema";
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
const no = (why: string) => ({ ok: false, why });
const ok = { ok: true };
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
  await db.insert(mentorAvailability).values([ana, budi].map(({ id }) => ({ mentorId: id, day: 0, from: 12 * 60, to: 14 * 60 })));
});

type Row = typeof mentorshipBookings.$inferSelect;
const put = async (startsAt = at("12:00"), more: Partial<typeof mentorshipBookings.$inferInsert> = {}) =>
  (await db.insert(mentorshipBookings).values({ mentorId: "ana", studentId: "wulan", startsAt, endsAt: later(startsAt), purpose: "Mine", ...more }).returning())[0]!;
const stored = async (id: number) => (await db.select().from(mentorshipBookings).where(eq(mentorshipBookings.id, id)))[0]!;
const free = async (id = "ana") => (await mentorSlots(id))!.map(({ startsAt }) => startsAt.toISOString().slice(8, 16));
const input = (startsAt: Date, more: object = {}) => ({ startsAt: startsAt.toISOString(), revision: 0, save: "a-first-move", by: "hand", ...more });
const move = (who: Member, { id }: Row, startsAt: Date, more?: object) => moveBooking(who, id, input(startsAt, who === ana ? { link, ...more } : more));
const change = (who: Member, { id }: Row, to: string, revision: number, more = {}) => changeBooking(who, id, { to, revision, save: `save-${to}-${revision}`, by: "hand", ...more });

describe("a student moves a session", () => {
  test("it stays the same one, its old time is free at once, and its mentor says yes to the new one", async () => {
    const [topic] = await db.select().from(topics).limit(1);
    const [course] = await db.insert(courses).values({ title: "Grid", description: "x", level: "Beginner", topicId: topic!.id, authorId: "ana", authorName: "ana", status: "published", publishedAt: now }).returning();
    const row = await put(undefined, { status: "confirmed", meetingUrl: link, mentorNote: "Bring it", courseId: course!.id, revision: 1 });
    expect(await free()).toEqual(["04T12:45", "04T13:30", "11T12:00", "11T12:45", "11T13:30"]);
    expect(await move(wulan, row, at("12:45", 11), { revision: 1 })).toEqual(ok);
    const moved = { ...row, status: "pending", startsAt: at("12:45", 11), endsAt: at("13:15", 11), movedBy: "wulan", movedFrom: at("12:00"), moves: 1, revision: 2, lastSave: "a-first-move", updatedAt: now };
    expect(await stored(row.id)).toEqual(moved);
    expect(await free()).toEqual(["04T12:00", "04T12:45", "04T13:30", "11T12:00", "11T13:30"]);
    // What was agreed on isn't any more.
    expect(await sessionForCalendar(wulan, row.id)).toBeUndefined();
    expect((await studentSessions(wulan)).ahead.sessions).toEqual([expect.objectContaining({ status: "pending", link: "", pickedBy: "student", movedFrom: at("12:00") })]);
    expect([await waitingRequests(ana), await waitingMoves(wulan)]).toEqual([1, 0]);

    await expect(change(wulan, row, "confirmed", 2, { link, note: "" })).rejects.toThrow(NotAllowed);
    expect(await change(wulan, row, "agreed", 2)).toEqual(no("changed"));
    expect(await change(ana, row, "confirmed", 2, { link, note: "" })).toEqual(ok);
    // A calendar that has the first file changes that entry.
    expect(await sessionForCalendar(wulan, row.id)).toMatchObject({ id: row.id, startsAt: at("12:45", 11), revision: 3, purpose: "Mine" });
  });

  test("it can lie over the time it has now, and keeps its length whatever the mentor changed since", async () => {
    await db.update(mentorProfiles).set({ sessionMinutes: 45, pauseMinutes: 0 });
    const row = await put(at("12:15"));
    expect((await sessionToMove(wulan, row.id))!.starts!.slice(0, 4)).toEqual([at("12:00"), at("12:30"), at("13:00"), at("13:30")].map(Number));
    expect(await move(wulan, row, at("12:00"))).toEqual(ok);
    expect(await stored(row.id)).toMatchObject({ startsAt: at("12:00"), endsAt: at("12:30") });
  });

  test("also while their mentor is closed for new ones, because it isn't one, and with the most sessions ahead", async () => {
    const row = await put();
    for (const day of [5, 6]) await put(at("12:00", day), { mentorId: "budi" });
    await db.update(mentorProfiles).set({ open: false, perDay: 1 });
    expect(await move(wulan, row, at("13:30"))).toEqual(ok);
  });
});

describe("a mentor moves a session", () => {
  test("the student says yes to it, and then has the link", async () => {
    const row = await put();
    expect(await move(ana, row, at("13:30"), { link: "meet.example.org/new" })).toEqual(ok);
    expect(await stored(row.id)).toMatchObject({ status: "pending", movedBy: "ana", meetingUrl: "https://meet.example.org/new" });
    expect([await waitingRequests(ana), await waitingMoves(wulan), await waitingMoves(ana)]).toEqual([0, 1, 0]);
    expect((await studentSessions(wulan)).ahead.sessions[0]).toMatchObject({ link: "", pickedBy: "mentor" });
    expect((await askingFor(wulan, "ana"))!.sessions[0]).toMatchObject({ confirmed: false, asksYou: true, link: "" });
    // Nobody says yes to their own time.
    for (const [to, more] of [["confirmed", { link, note: "" }], ["declined", { note: "" }]] as const) expect(await change(ana, row, to, 1, more)).toEqual(no("changed"));
    await expect(change(ana, row, "agreed", 1)).rejects.toThrow(NotAllowed);
    expect(await change(wulan, row, "agreed", 1)).toEqual(ok);
    expect((await studentSessions(wulan)).ahead.sessions[0]).toMatchObject({ status: "confirmed", link: "https://meet.example.org/new" });
    expect((await askingFor(wulan, "ana"))!.sessions[0]).toMatchObject({ confirmed: true, asksYou: false });
    expect(await waitingMoves(wulan)).toBe(0);
  });

  test("without a link, or with something else, nothing moves", async () => {
    const row = await put();
    for (const link of [undefined, "", "javascript:alert(1)", `https://meet.example.org/${"a".repeat(limits.link)}`]) expect(await move(ana, row, at("13:30"), { link })).toEqual(no("invalid"));
    expect(await stored(row.id)).toEqual(row);
  });

  test("either can call it off while it waits, and the student can pick yet another time", async () => {
    const [first, second, third] = [await put(), await put(at("12:00", 11)), await put(at("13:30", 11))];
    for (const [row, time] of [[first, "13:30"], [second, "12:45"]] as const) expect(await move(ana, row, at(time))).toEqual(ok);
    expect(await change(ana, first, "cancelled", 1, { reason: "Ill" })).toEqual(ok);
    expect(await change(wulan, second, "cancelled", 1, { reason: "Ill" })).toEqual(ok);
    expect(await move(ana, third, at("12:45"))).toEqual(ok);
    expect(await move(wulan, third, at("12:00"), { revision: 1, save: "another-move" })).toEqual(ok);
    expect(await waitingRequests(ana)).toBe(1);
  });

  test.each([
    ["suspended", () => db.update(mentorProfiles).set({ suspendedAt: now })],
    ["not a mentor any more", () => db.update(members).set({ role: "student" })],
  ])("with a mentor who is %s nobody agrees on a new time", async (_, take) => {
    const [row, moved] = [await put(), await put(at("12:00", 11))];
    await move(ana, moved, at("12:45", 11));
    await take();
    for (const who of [wulan, ana]) {
      expect(await move(who, row, at("13:30"))).toEqual(no("closed"));
      const page = (await sessionToMove(who, row.id))!;
      expect([page.closed, page.starts]).toEqual([true, undefined]);
    }
    expect(await change(wulan, moved, "agreed", 1)).toEqual(no("changed"));
    expect(await stored(row.id)).toEqual(row);
  });
});

describe("a time that can't be", () => {
  test("only a free time of the mentor will do, with their notice, their pause and their most in a day", async () => {
    vi.setSystemTime(at("11:20"));
    const row = await put(at("13:30"));
    await put(at("12:45", 11), { studentId: "tono", status: "confirmed" });
    // Too soon, taken, too close to one that is taken, outside of the hours, over, and the time it has.
    for (const time of [at("12:00"), at("12:45", 11), at("12:30", 11), at("15:00"), at("10:00"), at("13:30")]) expect(await move(wulan, row, time)).toEqual(no("slot-taken"));
    await db.update(mentorProfiles).set({ perDay: 1 });
    expect(await move(wulan, row, at("12:00", 11))).toEqual(no("slot-taken"));
    // On its own day it doesn't count against itself.
    expect((await sessionToMove(wulan, row.id))!.starts).toEqual([+at("12:45")]);
    expect(await stored(row.id)).toEqual(row);
  });

  test("a student is never in two calls at once, and the mentor isn't told that it is why", async () => {
    const row = await put();
    await put(at("13:40"), { mentorId: "budi" });
    await put(at("12:40"), { mentorId: "budi", status: "cancelled" });
    for (const who of [wulan, ana]) {
      expect((await sessionToMove(who, row.id))!.starts!.slice(0, 2)).toEqual([+at("12:45"), +at("12:00", 11)]);
      expect(await move(who, row, at("13:30"))).toEqual(no("slot-taken"));
    }
    expect(await move(wulan, row, at("12:45"))).toEqual(ok);
  });

  test("of two who want the same time one gets it, whether they move or ask", async () => {
    const [mine, theirs] = [await put(), await put(at("12:45"), { studentId: "tono" })];
    const got = await Promise.all([move(wulan, mine, at("13:30")), move(tono, theirs, at("13:30")), createBooking(sari, { mentor: "ana", startsAt: at("13:30").toISOString(), endsAt: at("14:00").toISOString(), purpose: "Me" })]);
    expect(got.filter((one) => one.ok)).toHaveLength(1);
    expect(got.filter((one) => !one.ok)).toEqual([no("slot-taken"), no("slot-taken")]);
  });

  test("the student, the mentor and the session are held on to in that order, before anything is worked out", async () => {
    const row = await put();
    const asked = await askedInside(db, () => move(ana, row, at("13:30")));
    expect(asked[0]).toMatch(/"members".*for no key update/s);
    expect(asked[1]).toMatch(/"mentor_profiles".*for update of/s);
    expect(asked[2]).toMatch(/"mentorship_bookings".*for update/s);
  });
});

describe("when it can be moved", () => {
  test.each([
    ["pending", "11:59", true],
    ["pending", "12:00", false],
    ["confirmed", "11:59", true],
    ["confirmed", "12:00", false],
    ["declined", "11:59", false],
    ["cancelled", "11:59", false],
    ["completed", "11:59", false],
  ] as const)("%s at %s: %s", async (status, time, may) => {
    vi.setSystemTime(at(time));
    for (const who of [ana, wulan]) {
      const row = await put(undefined, { status });
      expect(Boolean((await sessionToMove(who, row.id))!.starts)).toBe(may);
      expect(await move(who, row, at("12:45", 11))).toEqual(may ? ok : no("changed"));
      if (!may) expect(await stored(row.id)).toEqual(row);
      await db.delete(mentorshipBookings);
    }
  });

  test(`${limits.sessionMoves} times, by both together`, async () => {
    const row = await put(undefined, { moves: limits.sessionMoves - 1 });
    expect((await sessionToMove(wulan, row.id))!.session.left).toBe(1);
    expect(await move(wulan, row, at("12:45"))).toEqual(ok);
    expect(await move(ana, row, at("13:30"), { revision: 1, save: "another-move" })).toEqual(no("changed"));
    const page = (await sessionToMove(ana, row.id))!;
    expect([page.session.left, page.closed, page.starts]).toEqual([0, false, undefined]);
  });

  test("the same move twice is fine, and one from an old page moves nothing", async () => {
    const row = await put();
    expect([await move(wulan, row, at("12:45")), await move(wulan, row, at("12:45"))]).toEqual([ok, ok]);
    expect(await stored(row.id)).toMatchObject({ moves: 1, revision: 1 });
    expect(await move(ana, row, at("13:30"), { save: "another-move" })).toEqual(no("changed"));
    expect(await change(ana, row, "confirmed", 0, { link, note: "" })).toEqual(no("changed"));
  });

  test("for everyone else it isn't there", async () => {
    const row = await put();
    for (const who of [tono, budi, sari]) {
      expect(await move(who, row, at("12:45"), { link })).toEqual(no("gone"));
      expect(await sessionToMove(who, row.id)).toBeUndefined();
    }
    expect(await move(wulan, { ...row, id: row.id + 1 }, at("12:45"))).toEqual(no("gone"));
    expect(await stored(row.id)).toEqual(row);
  });
});

test("the page gets both names, what the mentor calls it, and the link only for the mentor", async () => {
  const [type] = await db.insert(mentorSessionTypes).values({ mentorId: "ana", title: "Code review", minutes: 30, position: 0 }).returning();
  const row = await put(undefined, { typeId: type!.id });
  const asked = await sessionToMove(wulan, row.id);
  expect(asked).toMatchObject({ by: "student", session: { mentor: "ana", student: "wulan", kind: "Code review", confirmed: false, purpose: "Mine", left: limits.sessionMoves }, timeZone: "UTC", link: undefined });
  expect((await sessionToMove(ana, row.id))!.link).toBe(link);
  await db.update(mentorshipBookings).set({ meetingUrl: "https://meet.example.org/this-one" });
  expect((await sessionToMove(ana, row.id))!.link).toBe("https://meet.example.org/this-one");
  expect((await mentorSessions(ana)).ahead.sessions[0]).toMatchObject({ movedFrom: null, moves: 0, pickedBy: "student" });
});

test("the address: members only, from this site only, and each answer has its status", async () => {
  const { id } = await put();
  const send = async (who: Member | undefined, startsAt: Date, { booking = String(id), origin = "http://site.test" } = {}) => {
    vi.mocked(currentMember).mockResolvedValue(who);
    return (await PUT(new Request("http://site.test/", { method: "PUT", headers: { origin }, body: JSON.stringify(input(startsAt)) }), { params: Promise.resolve({ booking }) })).status;
  };
  expect(await send(undefined, at("12:45"))).toBe(401);
  expect(await send(wulan, at("12:45"), { origin: "http://other.test" })).toBe(403);
  expect(await send(tono, at("12:45"))).toBe(404);
  expect(await send(wulan, at("12:45"), { booking: "abc" })).toBe(404);
  expect(await send(ana, at("12:45"))).toBe(422);
  expect(await send(wulan, at("12:10"))).toBe(409);
  expect(await send(wulan, at("12:45"))).toBe(200);
});
