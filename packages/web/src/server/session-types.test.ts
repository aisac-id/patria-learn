import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "../app/api/mentors/[mentor]/slots/route";
import { PUT } from "../app/api/my-mentorship/session-types/route";
import { limits } from "../limits";
import { mentorSlots, mentorStarts } from "./availability";
import { studentSessions } from "./booking-states";
import { askingFor, createBooking, sessionForCalendar } from "./bookings";
import { askedInside, useTestDatabase } from "./db/for-tests";
import { members, mentorAvailability, mentorProfiles, mentorSessionTypes, mentorshipBookings } from "./db/schema";
import { currentMember } from "./member";
import { NotAllowed, type Member } from "./permissions";
import { mySessionTypes, offeredBy, saveSessionTypes } from "./session-types";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, role: Member["role"]): Member => ({ id, name: id, image: null, role, isAdmin: false });
const [ana, budi, wulan] = [member("ana", "mentor"), member("budi", "mentor"), member("wulan", "student")];
/** A Monday. Both have time that day from 12:00 to 14:00, and a session is usually 30 minutes long, with 15 between two. */
const now = new Date("2027-01-04T00:00Z");
const at = (time: string) => new Date(`2027-01-04T${time}Z`);
const type = (title: string, more: object = {}) => ({ id: null as number | null, title, description: "", minutes: 30, intake: "", active: true, ...more });
let saves = 0;
const from = (revision: number, ...types: object[]) => ({ revision, save: `save-number-${++saves}`, by: "hand", types });
const no = (why: string) => ({ ok: false, why });
const titles = async (who = ana) => (await mySessionTypes(who))!.types.map(({ title }) => title);

let db: Awaited<ReturnType<typeof useTestDatabase>>;
beforeAll(async () => {
  db = await useTestDatabase();
  vi.useFakeTimers({ toFake: ["Date"], now });
}, 30_000);
afterAll(() => void vi.useRealTimers());
beforeEach(async () => {
  await db.execute(sql`truncate members, mentor_profiles, mentor_availability, mentor_session_types, mentorship_bookings restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values([ana, budi].map(({ id }) => ({ memberId: id, headline: "Developer", bio: "Me", timeZone: "UTC", noticeHours: 1, daysAhead: 5, open: true, revision: 1 })));
  await db.insert(mentorAvailability).values([ana, budi].map(({ id }) => ({ mentorId: id, day: 0, from: 12 * 60, to: 14 * 60 })));
});

describe("what a mentor offers", () => {
  test("it starts empty, comes back as it was saved, and each new one gets a number", async () => {
    expect(await mySessionTypes(ana)).toEqual({ types: [], revision: 1 });
    expect(await saveSessionTypes(ana, from(1, type(" Code  review ", { description: "Together\r\n", minutes: 45, intake: " The link " }), type("CV", { active: false })))).toEqual({ ok: true, revision: 2, ids: [1, 2] });
    expect(await mySessionTypes(ana)).toEqual({
      types: [
        { id: 1, title: "Code review", description: "Together", minutes: 45, intake: "The link", active: true },
        { id: 2, title: "CV", description: "", minutes: 30, intake: "", active: false },
      ],
      revision: 2,
    });
    // Students get only what they can pick.
    expect((await offeredBy("ana")).map(({ title }) => title)).toEqual(["Code review"]);
    expect(await offeredBy("budi")).toEqual([]);
  });

  test("they can be moved, changed, added and deleted in one save, and keep their numbers", async () => {
    await saveSessionTypes(ana, from(1, type("A"), type("B"), type("C")));
    await saveSessionTypes(budi, from(1, type("Budi's")));
    expect(await saveSessionTypes(ana, from(2, type("C", { id: 3 }), type("New"), type("A, longer", { id: 1, minutes: 60 })))).toEqual({ ok: true, revision: 3, ids: [3, 5, 1] });
    expect(await titles()).toEqual(["C", "New", "A, longer"]);
    expect(await titles(budi)).toEqual(["Budi's"]);
    expect(await saveSessionTypes(ana, from(3))).toEqual({ ok: true, revision: 4, ids: [] });
    expect(await titles(budi)).toEqual(["Budi's"]);
  });

  test("the member is held on to before anything is read, as when the page is saved", async () => {
    const asked = await askedInside(db, () => saveSessionTypes(ana, from(1, type("A"))));
    expect(asked[0]).toContain("for no key update");
  });

  test("the same save twice counts once and gives the same numbers, and one from an older page changes nothing", async () => {
    const save = from(1, type("A"), type("B"));
    await saveSessionTypes(ana, save);
    expect(await saveSessionTypes(ana, save)).toEqual({ ok: true, revision: 2, ids: [1, 2] });
    expect(await saveSessionTypes(ana, from(1, type("Older")))).toEqual(no("changed"));
    expect(await titles()).toEqual(["A", "B"]);
  });

  test.each([
    ["no name", [type("  ")]],
    ["too long a name", [type("a".repeat(limits.typeTitle + 1))]],
    ["too much said", [type("A", { description: "a".repeat(limits.typeText + 1) })]],
    ["too much asked", [type("A", { intake: "a".repeat(limits.typeText + 1) })]],
    ["a length nobody can pick", [type("A", { minutes: 20 })]],
    ["the same one twice", [type("A", { id: 1 }), type("B", { id: 1 })]],
    ["one of another mentor", [type("A", { id: 2 })]],
    ["one that isn't there", [type("A", { id: 99 })]],
    ["too many", Array.from({ length: limits.sessionTypes + 1 }, () => type("A"))],
  ])("%s is refused, and changes nothing", async (_, types) => {
    await saveSessionTypes(ana, from(1, type("Mine")));
    await saveSessionTypes(budi, from(1, type("Budi's")));
    expect(await saveSessionTypes(ana, from(2, ...types))).toEqual(no("invalid"));
    expect([await titles(), await titles(budi), (await mySessionTypes(ana))!.revision]).toEqual([["Mine"], ["Budi's"], 2]);
  });

  test("it needs a page and the role, and comes from this site only", async () => {
    await expect(saveSessionTypes(wulan, from(0))).rejects.toThrow(NotAllowed);
    await expect(mySessionTypes(wulan)).rejects.toThrow(NotAllowed);
    const put = (who: Member | undefined, origin = "http://site.test") => {
      vi.mocked(currentMember).mockResolvedValue(who);
      return PUT(new Request("http://site.test/api/my-mentorship/session-types", { method: "PUT", headers: { origin }, body: JSON.stringify(from(1, type("A"))) }));
    };
    expect([(await put(undefined)).status, (await put(wulan)).status, (await put(ana, "http://other.test")).status]).toEqual([401, 403, 403]);
    const saved = await put(ana);
    expect(await saved.json()).toEqual({ ok: true, revision: 2, ids: [1] });
    await db.delete(mentorProfiles).where(eq(mentorProfiles.memberId, "ana"));
    expect(await mySessionTypes(ana)).toBeUndefined();
    expect(await saveSessionTypes(ana, from(2, type("A")))).toEqual(no("gone"));
  });
});

describe("booking one of them", () => {
  beforeEach(async () => {
    await saveSessionTypes(ana, from(1, type("Quick question", { minutes: 15 }), type("Long talk", { minutes: 60 }), type("Old", { active: false })));
    await saveSessionTypes(budi, from(1, type("Budi's")));
  });
  const asks = (time: string, minutes: number, id: number | null) => ({ mentor: "ana", startsAt: at(time).toISOString(), endsAt: new Date(+at(time) + minutes * 60_000).toISOString(), purpose: "My grid", course: null, type: id });
  const starts = async (id: number | undefined) => (await mentorSlots("ana", { type: id }))?.map(({ startsAt }) => startsAt.toISOString().slice(11, 16));

  test("the free times are as long as it is, and without one as long as the mentor's sessions usually are", async () => {
    expect(await starts(1)).toEqual(["12:00", "12:30", "13:00", "13:30"]);
    expect(await starts(2)).toEqual(["12:00"]);
    expect(await starts(undefined)).toEqual(["12:00", "12:45", "13:30"]);
    for (const id of [3, 4, 99]) expect(await starts(id), String(id)).toBeUndefined();
    const all = await mentorStarts("ana", [15, 60, 60]);
    expect(Object.fromEntries(Object.entries(all).map(([minutes, times]) => [minutes, times.length]))).toEqual({ 15: 4, 60: 1 });
    expect(all[60]).toEqual([+at("12:00")]);
  });

  test("a mentor who is closed or can't be seen has no times for a page either", async () => {
    await db.update(mentorProfiles).set({ open: false });
    expect(await mentorStarts("ana", [15])).toEqual({});
    await db.update(mentorProfiles).set({ open: true, suspendedAt: now });
    expect([await mentorStarts("ana", [15]), await starts(1)]).toEqual([{}, undefined]);
  });

  test("the address takes one by its number, and says nothing about another mentor's", async () => {
    const get = async (query: string) => {
      const answer = await GET(new Request(`http://site.test/api/mentors/ana/slots${query}`), { params: Promise.resolve({ mentor: "ana" }) });
      return [answer.status, ((await answer.json()) as { slots?: unknown[] }).slots?.length];
    };
    expect([await get("?type=1"), await get("?type=4"), await get("?type=3"), await get("?type=x"), await get("")]).toEqual([[200, 4], [404, undefined], [404, undefined], [422, undefined], [200, 3]]);
  });

  test("it is stored with the session, and both read its name in their lists and in the calendar file", async () => {
    expect(await createBooking(wulan, asks("12:30", 15, 1))).toEqual({ ok: true, id: 1 });
    expect(await createBooking(wulan, asks("12:30", 15, 1))).toEqual({ ok: true, id: 1 });
    // The same time for something else isn't the same request.
    expect(await createBooking(wulan, asks("12:30", 15, null))).toEqual(no("own-session"));
    const kind = async () => [(await askingFor(wulan, "ana"))!.sessions[0]!.kind, (await studentSessions(wulan)).ahead.sessions[0]!.kind, (await sessionForCalendar(wulan, 1))!.kind];
    await db.update(mentorshipBookings).set({ status: "confirmed" });
    expect(await kind()).toEqual(Array(3).fill("Quick question"));
    // Off the list it keeps its name, and deleted it doesn't. The session stays either way.
    await saveSessionTypes(ana, from(2, type("Quick question", { id: 1, minutes: 15, active: false })));
    expect(await kind()).toEqual(Array(3).fill("Quick question"));
    await saveSessionTypes(ana, from(3));
    expect(await kind()).toEqual([null, null, null]);
  });

  test("a time of another length, and what this mentor doesn't offer, are refused", async () => {
    expect(await createBooking(wulan, asks("12:00", 30, 1))).toEqual(no("slot-taken"));
    expect(await createBooking(wulan, asks("12:45", 30, 2))).toEqual(no("slot-taken"));
    for (const id of [3, 4, 99]) expect(await createBooking(wulan, asks("12:00", 30, id)), String(id)).toEqual(no("type-gone"));
    for (const id of [0, 1.5, "1"]) expect(await createBooking(wulan, asks("12:00", 15, id as number)), String(id)).toEqual(no("invalid"));
    expect(await db.$count(mentorshipBookings)).toBe(0);
    // Without one it is a session of the usual length, also from a page that doesn't know about them.
    const { type: _, ...older } = asks("12:45", 30, null);
    expect(await createBooking(wulan, older)).toEqual({ ok: true, id: 1 });
  });

  test("all of them go with the mentor's page", async () => {
    await createBooking(wulan, asks("12:00", 60, 2));
    await db.delete(mentorProfiles).where(eq(mentorProfiles.memberId, "ana"));
    expect((await db.select({ id: mentorSessionTypes.id }).from(mentorSessionTypes)).map(({ id }) => id)).toEqual([4]);
    expect(await db.$count(mentorshipBookings)).toBe(1);
  });
});
