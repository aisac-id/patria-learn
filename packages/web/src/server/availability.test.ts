import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "../app/api/mentors/[mentor]/slots/route";
import { PUT } from "../app/api/my-mentorship/availability/route";
import { limits } from "../limits";
import { mentorSlots, myHours, saveHours } from "./availability";
import { askedInside, useTestDatabase } from "./db/for-tests";
import { members, mentorAvailability, mentorAvailabilityOverrides, mentorProfiles } from "./db/schema";
import { currentMember } from "./member";
import { saveMentorPage } from "./mentors";
import { NotAllowed, type Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "mentor", isAdmin: false, ...more });
const [ana, budi, wulan] = [member("ana"), member("budi"), member("wulan", { role: "student" })];
const range = (from: number, to: number) => ({ from: from * 60, to: to * 60 });
const week = (...days: { from: number; to: number }[][]) => Array.from({ length: 7 }, (_, day) => days[day] ?? []);
/** Monday from 19:00 to 21:00 in Jakarta, and two days that differ. 4 January 2027 is a Monday. */
const hours = {
  timeZone: "Asia/Jakarta",
  sessionMinutes: 60,
  pauseMinutes: 0,
  noticeHours: 2,
  daysAhead: 14,
  perDay: null as number | null,
  perWeek: null as number | null,
  week: week([range(19, 21)]),
  days: [
    { date: "2027-01-06", ranges: [range(8, 9), range(10, 11)] },
    { date: "2027-01-11", ranges: [] },
  ],
};
const now = new Date("2027-01-04T00:00Z");
let saves = 0;
const from = (revision: number, more: object = {}) => ({ ...hours, ...more, revision, save: `save-number-${++saves}`, by: "hand" });
const invalid = { ok: false, why: "invalid" };
const starts = async (id: string, asked: object = {}) => (await mentorSlots(id, { now, ...asked }))?.map(({ startsAt }) => startsAt.toISOString().slice(0, 16));

let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
}, 30_000);
/** Ana and Budi have a page, and are open. */
beforeEach(async () => {
  vi.mocked(currentMember).mockResolvedValue(ana);
  await db.execute(sql`truncate members, mentor_profiles, mentor_availability, mentor_availability_overrides restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values([ana, budi].map(({ id }) => ({ memberId: id, headline: "Developer", bio: "Me", languages: ["English"], timeZone: "UTC", open: true, revision: 1 })));
});
const everything = async () => ({
  pages: await db.select().from(mentorProfiles).orderBy(mentorProfiles.memberId),
  week: await db.select().from(mentorAvailability).orderBy(mentorAvailability.id),
  days: await db.select().from(mentorAvailabilityOverrides).orderBy(mentorAvailabilityOverrides.id),
});

describe("saving", () => {
  test("a mentor starts without hours and with the usual rules, and gets back what they saved", async () => {
    expect(await myHours(ana, now)).toEqual({ hours: { timeZone: "UTC", sessionMinutes: 30, pauseMinutes: 15, noticeHours: 24, daysAhead: 30, perDay: null, perWeek: null, week: week(), days: [] }, open: true, suspended: false, revision: 1 });
    expect(await saveHours(ana, from(1))).toEqual({ ok: true, revision: 2 });
    expect(await myHours(ana, now)).toEqual({ hours, open: true, suspended: false, revision: 2 });
    // All of them at once: what isn't in the next save is gone.
    const less = { week: week([], [range(0, 24)]), days: [] };
    expect(await saveHours(ana, from(2, less))).toEqual({ ok: true, revision: 3 });
    expect((await myHours(ana, now))!.hours).toEqual({ ...hours, ...less });
  });

  test("hours are put in order, and nobody changes another mentor's or their page along with it", async () => {
    await saveHours(budi, from(1));
    const before = await everything();
    const sent = { week: week([range(20, 22), range(8, 10)]), days: [{ date: "2027-02-02", ranges: [range(12, 13), range(9, 10)] }, { date: "2027-02-01", ranges: [] }], timeZone: "asia/tokyo", mentorId: "budi", memberId: "budi", headline: "Changed", open: false };
    expect(await saveHours(ana, from(1, sent))).toEqual({ ok: true, revision: 2 });
    expect((await myHours(ana, now))!.hours).toMatchObject({ timeZone: "Asia/Tokyo", week: week([range(8, 10), range(20, 22)]), days: [{ date: "2027-02-01", ranges: [] }, { date: "2027-02-02", ranges: [range(9, 10), range(12, 13)] }] });
    const after = await everything();
    expect(after.pages[0]).toMatchObject({ headline: "Developer", open: true });
    const ofBudi = (all: typeof before) => [all.pages[1], ...[...all.week, ...all.days].filter(({ mentorId }) => mentorId === "budi")];
    expect(ofBudi(after)).toEqual(ofBudi(before));
  });

  test("a day that is over isn't shown any more, by the clocks where the mentor is", async () => {
    await saveHours(ana, from(1));
    const dates = async (at: string) => (await myHours(ana, new Date(at)))!.hours.days.map(({ date }) => date);
    // In Jakarta the 6th ends at 17:00 in UTC.
    expect(await dates("2027-01-06T16:59Z")).toEqual(["2027-01-06", "2027-01-11"]);
    expect(await dates("2027-01-06T17:00Z")).toEqual(["2027-01-11"]);
  });

  test("the same save twice counts once, and one from an older page changes nothing. Their page counts too", async () => {
    const first = from(1);
    await saveHours(ana, first);
    const before = await everything();
    expect(await saveHours(ana, first)).toEqual({ ok: true, revision: 2 });
    expect(await saveHours(ana, from(1, { week: week() }))).toEqual({ ok: false, why: "changed" });
    expect(await everything()).toEqual(before);
    const page = { headline: "New", bio: "Me", languages: ["English"], topics: [], timeZone: "UTC", sessionMinutes: 30, meetingUrl: "", bookingNote: "", open: true, save: "save-of-the-page", by: "hand" };
    expect(await saveMentorPage(ana, { ...page, revision: 2 })).toEqual({ ok: true, revision: 3 });
    expect(await saveHours(ana, from(2))).toEqual({ ok: false, why: "changed" });
    expect((await myHours(ana, now))!.hours).toMatchObject({ timeZone: "UTC", sessionMinutes: 30, week: hours.week });
  });

  test("the member is held on to before anything is read, as when the page is saved", async () => {
    const asked = await askedInside(db, () => saveHours(ana, from(1)));
    expect(asked.findIndex((text) => text.includes("for no key update"))).toBeLessThan(asked.findIndex((text) => text.includes("revision")));
  });

  const quarter = (at: number) => ({ from: at * 45, to: at * 45 + 30 });
  test("the most that fits is stored, and one more isn't", async () => {
    const short = { sessionMinutes: 30 };
    const full = week(...Array.from({ length: 7 }, () => [0, 1, 2, 3].map(quarter)));
    const date = (at: number) => new Date(Date.UTC(2027, 1, 1 + at)).toISOString().slice(0, 10);
    const days = (amount: number) => Array.from({ length: amount }, (_, at) => ({ date: date(at), ranges: [] as { from: number; to: number }[] }));
    expect(full.flat()).toHaveLength(limits.hoursPerWeek);
    expect(await saveHours(ana, from(1, { ...short, week: full.with(6, [0, 1, 2, 3, 4].map(quarter)) }))).toEqual(invalid);
    expect(await saveHours(ana, from(1, { ...short, days: days(limits.daysThatDiffer + 1) }))).toEqual(invalid);
    const whole = Array.from({ length: 48 }, (_, at) => ({ from: at * 30, to: at * 30 + 30 }));
    expect(await saveHours(ana, from(1, { ...short, week: full, days: days(limits.daysThatDiffer).with(0, { date: date(0), ranges: whole }) }))).toEqual({ ok: true, revision: 2 });
    expect((await myHours(ana, now))!.hours.days).toHaveLength(limits.daysThatDiffer);
    expect((await myHours(ana, now))!.hours.days[0]!.ranges).toEqual(whole);
  });

  test("what can't be hours is refused, and changes nothing", async () => {
    await saveHours(ana, from(1));
    const before = await everything();
    const wrong: Record<string, object> = {
      "over each other": { week: week([range(9, 11), range(10, 12)]) },
      "the same twice": { week: week([range(9, 11), range(9, 11)]) },
      "over each other on a day that differs": { days: [{ date: "2027-01-06", ranges: [range(9, 11), range(10, 12)] }] },
      "the wrong way round": { week: week([{ from: 600, to: 540 }]) },
      "too short for a session": { week: week([{ from: 540, to: 599 }]) },
      "too short on a day that differs": { days: [{ date: "2027-01-06", ranges: [{ from: 540, to: 599 }] }] },
      "past midnight": { week: week([{ from: 1380, to: 1441 }]) },
      "before midnight": { week: week([{ from: -60, to: 60 }]) },
      "half a minute": { week: week([{ from: 540.5, to: 700 }]) },
      "six days": { week: week().slice(1) },
      "eight days": { week: [...week(), []] },
      "a day twice": { days: [{ date: "2027-01-06", ranges: [] }, { date: "2027-01-06", ranges: [range(8, 9)] }] },
      "no such day": { days: [{ date: "2027-02-30", ranges: [] }] },
      "no such year": { days: [{ date: "0000-01-01", ranges: [] }] },
      "a day in words": { days: [{ date: "tomorrow", ranges: [] }] },
      "no such zone": { timeZone: "Asia/Nowhere" },
      "a length nobody can pick": { sessionMinutes: 50 },
      "a pause too long": { pauseMinutes: limits.pauseMinutes + 1 },
      "a pause below nothing": { pauseMinutes: -1 },
      "no notice": { noticeHours: 0 },
      "too much notice": { noticeHours: limits.noticeHours + 1, daysAhead: 60 },
      "too far ahead": { daysAhead: limits.daysAhead + 1 },
      "less far ahead than the notice": { noticeHours: 48, daysAhead: 2 },
      "no week": { week: undefined },
      "no session in a day": { perDay: 0 },
      "too many in a day": { perDay: limits.sessionsPerDay + 1 },
      "too many in a week": { perWeek: limits.sessionsPerWeek + 1 },
      "half a session": { perWeek: 1.5 },
    };
    for (const [name, more] of Object.entries(wrong)) expect(await saveHours(ana, from(2, more)), name).toEqual(invalid);
    for (const nothing of [undefined, null, 5, {}, []]) expect(await saveHours(ana, nothing)).toEqual(invalid);
    expect(await everything()).toEqual(before);
    // Two that only touch are fine.
    expect(await saveHours(ana, from(2, { week: week([range(9, 10), range(10, 11)]), noticeHours: 47, daysAhead: 2 }))).toEqual({ ok: true, revision: 3 });
  });

  test("without a page there is nowhere to keep them, and a student has none", async () => {
    await db.delete(mentorProfiles).where(eq(mentorProfiles.memberId, "ana"));
    expect(await myHours(ana, now)).toBeUndefined();
    expect(await saveHours(ana, from(0))).toEqual({ ok: false, why: "gone" });
    await expect(myHours(wulan, now)).rejects.toThrow(NotAllowed);
    await expect(saveHours(wulan, from(0))).rejects.toThrow(NotAllowed);
    expect(await db.$count(mentorAvailability)).toBe(0);
  });
});

describe("the free times", () => {
  test("they come out of the hours, the days that differ and the rules", async () => {
    await saveHours(ana, from(1));
    // Monday from 19:00 in Jakarta, Wednesday's own hours, and no Monday the 11th. The 18th is the last day ahead, and too late by then.
    expect(await starts("ana")).toEqual(["2027-01-04T12:00", "2027-01-04T13:00", "2027-01-06T01:00", "2027-01-06T03:00"]);
    expect(await starts("ana", { now: new Date("2027-01-04T10:30Z") })).toEqual(["2027-01-04T13:00", "2027-01-06T01:00", "2027-01-06T03:00"]);
    expect(await starts("ana", { from: new Date("2027-01-05T00:00Z"), to: new Date("2027-01-06T03:00Z") })).toEqual(["2027-01-06T01:00"]);
    // One day later the next Monday is near enough.
    expect(await starts("ana", { now: new Date("2027-01-05T00:00Z") })).toEqual(["2027-01-06T01:00", "2027-01-06T03:00", "2027-01-18T12:00", "2027-01-18T13:00"]);
    expect(await starts("budi")).toEqual([]);
  });

  test("the most in a day and in a week is kept, and can be taken away again", async () => {
    expect((await myHours(ana, now))!.hours).toMatchObject({ perDay: null, perWeek: null });
    await saveHours(ana, from(1, { perDay: limits.sessionsPerDay, perWeek: limits.sessionsPerWeek }));
    expect((await myHours(ana, now))!.hours).toMatchObject({ perDay: 10, perWeek: 30 });
    // A page from before there was one leaves them out.
    await saveHours(ana, from(2, { perDay: undefined, perWeek: undefined }));
    expect((await myHours(ana, now))!.hours).toMatchObject({ perDay: null, perWeek: null });
    for (const more of [{ perDay: 0 }, { perWeek: 31 }]) await expect(db.update(mentorProfiles).set(more)).rejects.toThrow();
  });

  test("a mentor who is closed has none. One who is suspended, has no role, no page or isn't there at all is the same nobody", async () => {
    await saveHours(ana, from(1));
    const change = (to: Partial<typeof mentorProfiles.$inferInsert>) => db.update(mentorProfiles).set(to).where(eq(mentorProfiles.memberId, "ana"));
    await change({ open: false });
    expect(await starts("ana")).toEqual([]);
    await change({ open: true, suspendedAt: new Date() });
    expect(await starts("ana")).toBeUndefined();
    await change({ open: false });
    expect(await starts("ana")).toBeUndefined();
    await change({ open: true, suspendedAt: null });
    await db.update(members).set({ role: "student" }).where(eq(members.id, "ana"));
    expect(await starts("ana")).toBeUndefined();
    for (const id of ["wulan", "nobody", "", "a b", "\0"]) expect(await starts(id), JSON.stringify(id)).toBeUndefined();
    // With the role back, they are as they were.
    await db.update(members).set({ role: "mentor" }).where(eq(members.id, "ana"));
    expect(await starts("ana")).toHaveLength(4);
  });
});

describe("the addresses", () => {
  const put = async (body: unknown, origin = "http://site.test") => {
    const response = await PUT(new Request("http://site.test/api/my-mentorship/availability", { method: "PUT", headers: { origin }, body: JSON.stringify(body) }));
    return [response.status, await response.json()];
  };
  const get = async (id: string, query = "") => {
    const response = await GET(new Request(`http://site.test/api/mentors/${id}/slots${query}`), { params: Promise.resolve({ mentor: id }) });
    return { status: response.status, cache: response.headers.get("cache-control"), body: (await response.json()) as { ok: boolean; why?: string; slots?: object[] } };
  };

  test("only a mentor changes hours, only their own, and only from this site", async () => {
    const before = await everything();
    expect(await put(from(1), "http://evil.example")).toEqual([403, { ok: false, why: "other-site" }]);
    vi.mocked(currentMember).mockResolvedValue(undefined);
    expect(await put(from(1))).toEqual([401, { ok: false, why: "signed-out" }]);
    vi.mocked(currentMember).mockResolvedValue(wulan);
    expect(await put(from(1))).toEqual([403, { ok: false, why: "not-allowed" }]);
    vi.mocked(currentMember).mockResolvedValue(ana);
    expect(await put(from(1, { week: [] }))).toEqual([422, invalid]);
    expect(await everything()).toEqual(before);
    expect(await put(from(1))).toEqual([200, { ok: true, revision: 2 }]);
    expect(await put(from(1))).toEqual([409, { ok: false, why: "changed" }]);
  });

  test("everyone can ask for the free times, and gets nothing else about the mentor", async () => {
    vi.mocked(currentMember).mockResolvedValue(undefined);
    await saveHours(ana, from(1, { week: week(...Array.from({ length: 7 }, () => [range(0, 24)])), days: [] }));
    const { status, cache, body } = await get("ana");
    expect([status, cache, Object.keys(body)]).toEqual([200, "no-store", ["ok", "slots"]]);
    expect(body.slots!.length).toBeGreaterThan(300);
    for (const slot of body.slots!) expect(slot).toEqual({ startsAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:00:00\.000Z$/), endsAt: expect.stringMatching(/Z$/) });
    const tomorrow = Date.now() + 86_400_000;
    const at = (hours: number) => encodeURIComponent(new Date(tomorrow + hours * 3_600_000).toISOString());
    expect((await get("ana", `?from=${at(0)}&to=${at(5)}`)).body.slots).toHaveLength(5);
    expect(await get("budi")).toMatchObject({ status: 200, body: { ok: true, slots: [] } });
  });

  test("a mentor nobody can see is a 404, and a question that isn't one a 422", async () => {
    for (const id of ["wulan", "nobody"]) expect(await get(id)).toMatchObject({ status: 404, cache: "no-store", body: { ok: false, why: "gone" } });
    for (const query of ["?from=tomorrow", "?from=", "?to=2027-13-01T00:00:00Z", "?from=2027-01-01", "?from=1&to=2"]) expect(await get("ana", query), query).toMatchObject({ status: 422, body: { ok: false, why: "invalid" } });
    expect((await get("ana", "?from=0001-01-01T00:00:00Z&to=9999-12-31T23:59:59Z&more=1")).status).toBe(200);
  });
});
