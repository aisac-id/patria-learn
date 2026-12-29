import { eq, sql } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as calendar } from "../app/api/group-sessions/[session]/calendar.ics/route";
import { PUT as end } from "../app/api/group-sessions/[session]/end/route";
import { PUT as change } from "../app/api/group-sessions/[session]/route";
import { DELETE as leave, PUT as sit } from "../app/api/group-sessions/[session]/seat/route";
import { POST as plan } from "../app/api/group-sessions/route";
import { limits } from "../limits";
import { mentorStarts } from "./availability";
import { useTestDatabase } from "./db/for-tests";
import { courses, groupSessionRsvps, groupSessions, members, mentorAvailability, mentorProfiles, mentorshipBookings, topics } from "./db/schema";
import { changeGroupSession, countGroupSessions, endGroupSession, giveUpSeat, groupSession, groupSessionAddresses, groupSessionsPerStep, groupSessionToChange, myGroupSessions, planGroupSession, plannedAny, planning, seatsOf, takeSeat, upcomingGroupSessions } from "./group-sessions";
import { currentMember } from "./member";
import { NotAllowed, type Member } from "./permissions";

vi.mock("./settings", () => ({ settings: () => ({ SITE_ADDRESS: "http://site.test" }) }));
vi.mock("./member", () => ({ currentMember: vi.fn() }));

const member = (id: string, more: Partial<Member> = {}): Member => ({ id, name: id, image: null, role: "student", isAdmin: false, ...more });
const [ana, budi] = [member("ana", { role: "mentor" }), member("budi", { role: "mentor" })];
const [wulan, tono, sari] = [member("wulan"), member("tono"), member("sari", { isAdmin: true })];
const no = (why: string) => ({ ok: false, why });
const yes = { ok: true };
const hour = 3_600_000;
/** On the hour, so many hours from now. */
const at = (hours: number) => new Date((Math.floor(Date.now() / hour) + 1 + hours) * hour);
let saves = 0;
const input = (from = 48, more: object = {}) => ({ title: "Reading a query plan", description: "Bring a query.", startsAt: at(from).toISOString(), endsAt: at(from + 1).toISOString(), capacity: 2, link: "https://meet.example.org/ana", topic: null, course: null, revision: 0, save: `save-number-${++saves}`, by: "hand", ...more });
let db: Awaited<ReturnType<typeof useTestDatabase>>;
let topicId = 0;
beforeAll(async () => {
  db = await useTestDatabase();
  topicId = (await db.select().from(topics).orderBy(topics.id).limit(1))[0]!.id;
}, 30_000);
beforeEach(async () => {
  await db.execute(sql`truncate members, courses, mentor_profiles, mentorship_bookings, group_sessions restart identity cascade`);
  await db.insert(members).values([ana, budi, wulan, tono, sari].map(({ id, name, role }) => ({ id, name, role, email: `${id}@example.com` })));
  await db.insert(mentorProfiles).values([ana, budi].map(({ id }) => ({ memberId: id, headline: "Developer", bio: "Me", timeZone: "UTC", noticeHours: 1, daysAhead: 14, open: true, meetingUrl: `https://meet.example.org/${id}` })));
  await db.insert(courses).values((["published", "draft"] as const).map((status) => ({ title: `A ${status} one`, description: "x", level: "Beginner" as const, topicId, authorId: "ana", authorName: "ana", status, publishedAt: status === "published" ? new Date() : null })));
});
/** One that is stored as it is, also when it couldn't be planned. */
const put = async (from = 48, more: Partial<typeof groupSessions.$inferInsert> = {}) =>
  (await db.insert(groupSessions).values({ mentorId: "ana", title: "Reading a query plan", description: "Bring a query.", startsAt: at(from), endsAt: at(from + 1), capacity: 2, meetingUrl: "https://meet.example.org/ana", ...more }).returning())[0]!.id;
const stored = async (id = 1) => (await db.select().from(groupSessions).where(eq(groupSessions.id, id)))[0]!;
const suspend = () => db.update(mentorProfiles).set({ suspendedAt: new Date() }).where(eq(mentorProfiles.memberId, "ana"));

describe("planning one", () => {
  test("everyone finds it, with the seats that are left and never the link", async () => {
    expect(await planGroupSession(ana, input(48, { title: " Reading\n a plan ", description: " Bring\r\none. ", link: "meet.example.org/ana", topic: topicId, course: 1 }))).toEqual({ ok: true, id: 1 });
    const { sessions, ...rest } = await upcomingGroupSessions();
    expect(rest).toEqual({ total: 1, steps: 1 });
    expect(sessions).toEqual([
      { id: 1, title: "Reading a plan", description: "Bring\none.", startsAt: at(48), endsAt: at(49), capacity: 2, going: 0, status: "scheduled", cancelReason: "", revision: 0, changedAt: expect.any(Date), mentor: { id: "ana", name: "ana" }, timeZone: "UTC", topic: { id: topicId, name: expect.any(String) }, course: { id: 1, title: "A published one" }, shown: true },
    ]);
    expect((await stored()).meetingUrl).toBe("https://meet.example.org/ana");
    expect(JSON.stringify([sessions, await groupSession(1), await groupSession(1, tono)])).not.toContain("meet.example.org");
  });

  test("the same one sent again is planned once, also at the same moment", async () => {
    const one = input();
    expect(await Promise.all([1, 2, 3].map(() => planGroupSession(ana, one)))).toEqual([1, 2, 3].map(() => ({ ok: true, id: 1 })));
    expect(await db.$count(groupSessions)).toBe(1);
  });

  test.each<[string, object]>([
    ["no title", { title: " \u200b" }],
    ["too long a title", { title: "a".repeat(limits.groupTitle + 1) }],
    ["no description", { description: "" }],
    ["too long a description", { description: "a".repeat(limits.groupText + 1) }],
    ["no seat", { capacity: 0 }],
    ["half a seat", { capacity: 1.5 }],
    ["too many seats", { capacity: limits.groupSeats + 1 }],
    ["no link", { link: "" }],
    ["a script for a link", { link: "javascript:alert(1)" }],
    ["an end before its start", { endsAt: at(47).toISOString() }],
    ["a length there isn't", { endsAt: new Date(+at(48) + 61 * 60_000).toISOString() }],
    ["a day that is over", { startsAt: at(-2).toISOString(), endsAt: at(-1).toISOString() }],
    ["a day too far ahead", { startsAt: at(limits.groupDaysAhead * 24 + 1).toISOString(), endsAt: at(limits.groupDaysAhead * 24 + 2).toISOString() }],
    ["no moment", { startsAt: "tomorrow" }],
    ["a draft", { course: 2 }],
    ["a course that isn't there", { course: 9 }],
    ["a topic that isn't there", { topic: 9999 }],
  ])("not with %s", async (_, wrong) => {
    expect(await planGroupSession(ana, input(48, wrong))).toEqual(no("invalid"));
    expect(await db.$count(groupSessions)).toBe(0);
  });

  test("not about a course of someone else, or a topic that an admin hid", async () => {
    expect(await planGroupSession(budi, input(48, { course: 1 }))).toEqual(no("invalid"));
    await db.update(topics).set({ hidden: true }).where(eq(topics.id, topicId));
    expect(await planGroupSession(ana, input(48, { topic: topicId }))).toEqual(no("invalid"));
    await db.update(topics).set({ hidden: false }).where(eq(topics.id, topicId));
  });

  test("only by a mentor with a page that everyone sees", async () => {
    for (const who of [wulan, sari]) await expect(planGroupSession(who, input())).rejects.toThrow(NotAllowed);
    await suspend();
    expect(await planGroupSession(ana, input())).toEqual(no("gone"));
    expect(await planning(ana)).toBeUndefined();
    await db.delete(mentorProfiles);
    expect(await planGroupSession(budi, input())).toEqual(no("gone"));
    expect(await plannedAny(ana)).toBe(false);
  });

  test("not at a time when they have something else, and right after it is fine", async () => {
    const booking = { mentorId: "ana", studentId: "wulan", purpose: "x" };
    await db.insert(mentorshipBookings).values([
      { ...booking, startsAt: at(48), endsAt: at(49), status: "confirmed" },
      { ...booking, startsAt: at(60), endsAt: at(61), status: "cancelled" },
      { ...booking, startsAt: at(70), endsAt: at(71), status: "pending" },
    ]);
    for (const taken of [48, 70]) expect(await planGroupSession(ana, input(taken)), String(taken)).toEqual(no("slot-taken"));
    expect(await planGroupSession(ana, input(47, { endsAt: new Date(+at(48) + hour / 2).toISOString() }))).toEqual(no("slot-taken"));
    expect(await planGroupSession(budi, input(48))).toMatchObject(yes);
    for (const free of [47, 49, 60]) expect(await planGroupSession(ana, input(free)), String(free)).toMatchObject(yes);
    expect(await planGroupSession(ana, input(60))).toEqual(no("slot-taken"));
  });

  test("a student can't book the mentor at that time", async () => {
    // All day, every day, with a session every half hour.
    await db.update(mentorProfiles).set({ pauseMinutes: 0 });
    await db.insert(mentorAvailability).values([0, 1, 2, 3, 4, 5, 6].map((day) => ({ mentorId: "ana", day, from: 0, to: 1440 })));
    const free = async () => (await mentorStarts("ana", [30]))[30]!;
    expect(await free()).toContain(+at(48));
    await planGroupSession(ana, input(48));
    const starts = await free();
    expect(starts.filter((start) => start < +at(49) && start + hour / 2 > +at(48))).toEqual([]);
    for (const start of [+at(48) - hour / 2, +at(49)]) expect(starts).toContain(start);
    // The pause they want between two sessions counts here too.
    await db.update(mentorProfiles).set({ pauseMinutes: 30 });
    expect((await free()).filter((start) => start < +at(49) + hour / 2 && start + hour > +at(48))).toEqual([]);
    await db.update(mentorProfiles).set({ pauseMinutes: 0 });
    await db.update(groupSessions).set({ status: "cancelled" });
    expect(await free()).toContain(+at(48));
  });

  test("as many as one mentor may have ahead", async () => {
    await db.insert(groupSessions).values(Array.from({ length: limits.groupSessionsAhead }, (_, nth) => ({ mentorId: "ana", title: "x", description: "x", startsAt: at(100 + nth * 2), endsAt: at(101 + nth * 2), capacity: 1, meetingUrl: "https://meet.example.org/ana" })));
    expect(await planGroupSession(ana, input())).toEqual(no("too-many"));
    await db.update(groupSessions).set({ status: "cancelled" }).where(eq(groupSessions.id, 1));
    expect(await planGroupSession(ana, input())).toMatchObject(yes);
  });
});

describe("a seat", () => {
  test("the last one goes to exactly one, however many ask at the same moment", async () => {
    await put(48, { capacity: 3 });
    const crowd = Array.from({ length: 12 }, (_, nth) => member(`one-${nth}`));
    await db.insert(members).values(crowd.map(({ id, name }) => ({ id, name, email: `${id}@example.com` })));
    const answers = await Promise.all(crowd.map((who) => takeSeat(who, 1)));
    expect(answers.filter(({ ok }) => ok)).toHaveLength(3);
    expect(answers.filter(({ ok }) => !ok)).toEqual(Array.from({ length: 9 }, () => no("full")));
    expect(await db.$count(groupSessionRsvps)).toBe(3);
    expect((await upcomingGroupSessions()).sessions[0]).toMatchObject({ going: 3, capacity: 3 });
  });

  test("again is fine, also when it is full, and giving it up makes room", async () => {
    await put(48, { capacity: 1 });
    for (let time = 0; time < 2; time++) expect(await takeSeat(wulan, 1)).toEqual(yes);
    expect(await takeSeat(tono, 1)).toEqual(no("full"));
    // Someone without a seat gives up nothing.
    expect(await giveUpSeat(tono, 1)).toEqual(yes);
    expect(await takeSeat(tono, 1)).toEqual(no("full"));
    for (let time = 0; time < 2; time++) expect(await giveUpSeat(wulan, 1)).toEqual(yes);
    expect(await takeSeat(tono, 1)).toEqual(yes);
    expect(await takeSeat(wulan, 1)).toEqual(no("full"));
    await giveUpSeat(tono, 1);
    expect(await takeSeat(wulan, 1)).toEqual(yes);
  });

  test("only who has one, and the mentor, get the link, and only until it ends", async () => {
    await put();
    await takeSeat(wulan, 1);
    const links = async (now?: Date) => Promise.all([undefined, tono, budi, sari, wulan, ana].map(async (who) => (await groupSession(1, who, now))!.link));
    const link = "https://meet.example.org/ana";
    expect(await links()).toEqual(["", "", "", "", link, link]);
    expect(await links(at(49))).toEqual(["", "", "", "", "", ""]);
    await giveUpSeat(wulan, 1);
    expect(await links()).toEqual(["", "", "", "", "", link]);
    await db.update(groupSessions).set({ status: "cancelled" });
    expect(await links()).toEqual(["", "", "", "", "", ""]);
  });

  test("not in one that is over, called off, hidden or not there, and not in one's own", async () => {
    const [over, off, done] = [await put(-3), await put(48, { status: "cancelled" }), await put(-1, { status: "completed", endsAt: at(2) })];
    for (const id of [over, off, done]) {
      expect(await takeSeat(wulan, id)).toEqual(no("closed"));
      expect(await giveUpSeat(wulan, id)).toEqual(no("closed"));
    }
    expect(await takeSeat(wulan, 9)).toEqual(no("gone"));
    expect(await giveUpSeat(wulan, 9)).toEqual(no("gone"));
    const ahead = await put(80);
    await expect(takeSeat(ana, ahead)).rejects.toThrow(NotAllowed);
    // It has started, and there is still something to hear.
    expect(await takeSeat(wulan, await put(-1, { endsAt: at(1) }))).toEqual(yes);
    await suspend();
    expect(await takeSeat(wulan, ahead)).toEqual(no("gone"));
    expect(await db.$count(groupSessionRsvps)).toBe(1);
  });
});

describe("changing and ending one", () => {
  test("its mentor changes it before it starts, with the seats that are taken", async () => {
    await put();
    for (const who of [wulan, tono]) await takeSeat(who, 1);
    expect(await changeGroupSession(ana, 1, input(72, { capacity: 1 }))).toEqual(no("full"));
    // Its own time is no other session.
    const one = input(48, { title: "Two plans", capacity: 3, topic: topicId });
    expect([await changeGroupSession(ana, 1, one), await changeGroupSession(ana, 1, one)]).toEqual([yes, yes]);
    expect(await groupSession(1, wulan)).toMatchObject({ title: "Two plans", capacity: 3, going: 2, revision: 1, seat: true });
    expect(await changeGroupSession(ana, 1, input(48))).toEqual(no("changed"));
    await put(60);
    expect(await changeGroupSession(ana, 1, input(60, { revision: 1 }))).toEqual(no("slot-taken"));
    expect(await changeGroupSession(ana, 1, input(48, { revision: 1, title: "" }))).toEqual(no("invalid"));
  });

  test("nobody else does, and not once it started or was called off", async () => {
    await put();
    await expect(changeGroupSession(budi, 1, input())).rejects.toThrow(NotAllowed);
    await expect(changeGroupSession(wulan, 1, input())).rejects.toThrow(NotAllowed);
    for (const who of [budi, wulan, sari]) await expect(endGroupSession(who, 1, { to: "cancelled", reason: "x", revision: 0, save: "save-of-another", by: "hand" })).rejects.toThrow(NotAllowed);
    expect(await changeGroupSession(ana, 9, input())).toEqual(no("gone"));
    expect(await changeGroupSession(ana, await put(-1, { endsAt: at(2) }), input(90))).toEqual(no("changed"));
    expect(await changeGroupSession(ana, await put(80, { status: "cancelled" }), input(90))).toEqual(no("changed"));
    expect(await stored()).toMatchObject({ title: "Reading a query plan", revision: 0 });
    expect([await groupSessionToChange(ana, 1), await groupSessionToChange(budi, 1), await groupSessionToChange(ana, 2), await groupSessionToChange(ana, 3)].map((found) => found?.id)).toEqual([1, undefined, undefined, undefined]);
  });

  const off = (more: object = {}) => ({ to: "cancelled", reason: " I am ill. ", revision: 0, save: "save-that-calls-off", by: "hand", ...more });
  const done = (more: object = {}) => ({ to: "completed", revision: 0, save: "save-that-completes", by: "hand", ...more });
  test("called off with a reason, which only who has a seat reads", async () => {
    await put();
    await takeSeat(wulan, 1);
    expect(await endGroupSession(ana, 1, off({ reason: " " }))).toEqual(no("invalid"));
    expect(await endGroupSession(ana, 1, done())).toEqual(no("changed"));
    expect([await endGroupSession(ana, 1, off()), await endGroupSession(ana, 1, off())]).toEqual([yes, yes]);
    expect(await endGroupSession(ana, 1, off({ save: "another-save", revision: 1 }))).toEqual(no("changed"));
    expect((await Promise.all([undefined, tono, wulan, ana].map((who) => groupSession(1, who)))).map((found) => [found!.status, found!.cancelReason])).toEqual([["cancelled", ""], ["cancelled", ""], ["cancelled", "I am ill."], ["cancelled", "I am ill."]]);
    expect((await upcomingGroupSessions()).total).toBe(0);
    expect((await seatsOf(wulan)).map(({ status, cancelReason }) => [status, cancelReason])).toEqual([["cancelled", "I am ill."]]);
  });

  test("completed once it started, and called off until it ends", async () => {
    const [running, over] = [await put(-1, { endsAt: at(1) }), await put(-5)];
    expect(await endGroupSession(ana, over, off())).toEqual(no("changed"));
    for (const id of [running, over]) expect(await endGroupSession(ana, id, done())).toEqual(yes);
    expect(await endGroupSession(ana, await put(-1, { endsAt: at(1) }), off())).toEqual(yes);
    expect(await endGroupSession(ana, 9, off())).toEqual(no("gone"));
  });

  test("someone who isn't a mentor any more can still call theirs off, and nothing else", async () => {
    await put();
    const before = { ...ana, role: "student" as const };
    await db.update(members).set({ role: "student" }).where(eq(members.id, "ana"));
    await expect(changeGroupSession(before, 1, input())).rejects.toThrow(NotAllowed);
    expect(await plannedAny(before)).toBe(true);
    expect((await myGroupSessions(before)).total).toBe(1);
    expect(await endGroupSession(before, 1, off())).toEqual(yes);
  });
});

describe("the lists", () => {
  test("what is ahead, the next first, by topic, mentor and course", async () => {
    await put(50, { topicId, courseId: 1 });
    await put(10);
    await put(30, { mentorId: "budi", topicId });
    // Running now counts. Over, called off and completed don't.
    await put(-1, { endsAt: at(1), title: "Now" });
    await put(-9);
    await put(90, { status: "cancelled" });
    await put(-1, { status: "completed", endsAt: at(1) });
    const ids = async (asked = {}) => (await upcomingGroupSessions(asked)).sessions.map(({ id }) => id);
    expect(await ids()).toEqual([4, 2, 3, 1]);
    expect(await ids({ topicId })).toEqual([3, 1]);
    expect(await ids({ mentorId: "budi" })).toEqual([3]);
    expect(await ids({ courseId: 1 })).toEqual([1]);
    expect(await ids({ mentorId: "" })).toEqual([]);
    const { all, topics: each } = await countGroupSessions();
    expect([all, each.get(topicId), each.get(null)]).toEqual([4, 2, 2]);
    expect((await groupSessionAddresses(3)).map(({ id }) => id)).toEqual([4, 2, 3]);
  });

  test("none of a mentor whose page isn't shown, but who has a seat keeps theirs", async () => {
    await put();
    await takeSeat(wulan, 1);
    await suspend();
    expect((await upcomingGroupSessions()).total).toBe(0);
    expect((await countGroupSessions()).all).toBe(0);
    expect(await groupSessionAddresses(9)).toEqual([]);
    expect((await Promise.all([undefined, tono, sari, wulan, ana].map((who) => groupSession(1, who)))).map((found) => found?.shown)).toEqual([undefined, undefined, undefined, false, false]);
    expect((await seatsOf(wulan)).map(({ id }) => id)).toEqual([1]);
  });

  test("a course that isn't published any more isn't named", async () => {
    await put(48, { courseId: 2 });
    expect((await groupSession(1))!.course).toBeNull();
  });

  test("a mentor sees who has a seat by name, in the order they took it, and never an email address", async () => {
    await put(48, { capacity: 5 });
    await put(-9, { title: "Over" });
    await put(20, { title: "Next" });
    for (const who of [tono, sari, wulan]) await takeSeat(who, 1);
    await giveUpSeat(sari, 1);
    // They come back, so they are last now.
    await giveUpSeat(tono, 1);
    await takeSeat(tono, 1);
    const mine = await myGroupSessions(ana);
    expect(mine.sessions.map(({ title, names, going }) => [title, names, going])).toEqual([["Next", [], 0], ["Reading a query plan", ["wulan", "tono"], 2], ["Over", [], 0]]);
    expect(JSON.stringify(mine)).not.toContain("@");
    expect((await myGroupSessions(budi)).total).toBe(0);
    for (const anyone of [await upcomingGroupSessions(), await groupSession(1, budi)]) expect(JSON.stringify(anyone)).not.toMatch(/wulan|tono/);
  });

  test("20 at a time", async () => {
    await db.insert(groupSessions).values(Array.from({ length: groupSessionsPerStep + 1 }, (_, nth) => ({ mentorId: nth % 2 ? "ana" : "budi", title: "x", description: "x", startsAt: at(10 + nth), endsAt: at(11 + nth), capacity: 1, meetingUrl: "https://meet.example.org/ana" })));
    for (const [steps, shown, is] of [[1, 20, 1], [2, 21, 2], [9, 21, 2], [Number.NaN, 20, 1], [-1, 20, 1]] as const) {
      const found = await upcomingGroupSessions({ steps });
      expect([found.sessions.length, found.steps, found.total], String(steps)).toEqual([shown, is, 21]);
    }
  });

  test("the form offers the mentor's own published courses, their time zone and usual link", async () => {
    expect(await planning(ana)).toEqual({ timeZone: "UTC", link: "https://meet.example.org/ana", courses: [{ id: 1, title: "A published one" }] });
    await expect(planning(wulan)).rejects.toThrow(NotAllowed);
  });
});

describe("the addresses", () => {
  const params = (session: string) => ({ params: Promise.resolve({ session }) });
  const request = (method: string, body?: unknown, origin = "http://site.test") => new Request("http://site.test/api", { method, headers: { origin }, body: body === undefined ? undefined : JSON.stringify(body) });
  test("ask for someone who is signed in, from this site, and for a number that can be one", async () => {
    const all: [string, (session: string, origin?: string) => Promise<Response>][] = [
      ["change", (session, origin) => change(request("PUT", input(), origin), params(session))],
      ["end", (session, origin) => end(request("PUT", { to: "completed", revision: 0, save: "save-that-completes", by: "hand" }, origin), params(session))],
      ["sit", (session, origin) => sit(request("PUT", undefined, origin), params(session))],
      ["leave", (session, origin) => leave(request("DELETE", undefined, origin), params(session))],
    ];
    for (const [what, send] of all) {
      vi.mocked(currentMember).mockResolvedValue(undefined);
      expect((await send("1")).status, what).toBe(401);
      vi.mocked(currentMember).mockResolvedValue(ana);
      expect((await send("1", "http://other.test")).status, what).toBe(403);
      for (const session of ["1", "x", "99999999999"]) expect((await send(session)).status, `${what} ${session}`).toBe(404);
    }
    vi.mocked(currentMember).mockResolvedValue(wulan);
    expect((await plan(request("POST", input()))).status).toBe(403);
    vi.mocked(currentMember).mockResolvedValue(ana);
    expect(await (await plan(request("POST", input()))).json()).toEqual({ ok: true, id: 1 });
    expect((await sit(request("PUT"), params("1"))).status).toBe(403);
    vi.mocked(currentMember).mockResolvedValue(wulan);
    expect((await sit(request("PUT"), params("1-reading"))).status).toBe(200);
  });

  test("the calendar file is only for who has a seat and the mentor, while it is ahead", async () => {
    await put();
    await takeSeat(wulan, 1);
    const get = async (who: Member | undefined) => {
      vi.mocked(currentMember).mockResolvedValue(who);
      return calendar(new Request("http://site.test/api"), params("1"));
    };
    for (const who of [undefined, tono, budi, sari]) expect((await get(who)).status).toBe(404);
    for (const who of [wulan, ana]) {
      const answer = await get(who);
      expect([answer.status, answer.headers.get("content-disposition")]).toEqual([200, 'attachment; filename="group-session-1.ics"']);
      const file = (await answer.text()).replaceAll("\r\n ", "");
      expect(file).toContain("UID:group-session-1@site.test\r\n");
      expect(file).toContain("SUMMARY:Reading a query plan\\, with ana\r\nDESCRIPTION:Bring a query.\\n\\nhttps://meet.example.org/ana\r\n");
      expect(file).not.toContain("wulan");
    }
    await db.update(groupSessions).set({ status: "cancelled" });
    expect((await get(wulan)).status).toBe(404);
  });
});
