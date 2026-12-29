import { describe, expect, test } from "vitest";
import { limits } from "../../limits";
import type { GroupSession } from "../../server/group-sessions";
import { emptyFields, lengthChoices, planNo, problems, rowOf, seatNo, seatsSaid, startOf, toFields, toInput } from "./words";

const now = new Date("2027-01-10T12:00Z");
const session: GroupSession = {
  id: 7,
  title: "Reading a plan",
  description: "Bring one.",
  startsAt: new Date("2027-01-14T12:00Z"),
  endsAt: new Date("2027-01-14T13:30Z"),
  capacity: 20,
  going: 17,
  status: "scheduled",
  cancelReason: "",
  revision: 0,
  changedAt: now,
  mentor: { id: "rina", name: "Rina" },
  timeZone: "Asia/Jakarta",
  topic: { id: 2, name: "Backend" },
  course: null,
  shown: true,
};

test("a row says when it is for whoever looks, and how many seats are left while it is ahead", () => {
  expect(rowOf(session, "Asia/Jakarta", now)).toEqual({ id: 7, title: "Reading a plan", href: "/sessions/7-reading-a-plan", mentor: "Rina", topic: "Backend", day: "Thursday, 14 January 2027", time: "19:00 to 20:30", seats: "3 of 20 seats left", state: undefined, notes: [] });
  expect(rowOf(session, "UTC", session.endsAt).seats).toBeUndefined();
  expect(rowOf({ ...session, status: "cancelled", cancelReason: "Ill" }, "UTC", now)).toMatchObject({ seats: undefined, state: "cancelled", notes: [{ label: "Why it was called off", text: "Ill" }] });
});

test("seats in words", () => {
  expect([[20, 0], [20, 20], [2, 3], [1, 0], [1, 1]].map(([capacity, going]) => seatsSaid({ capacity: capacity!, going: going! }))).toEqual(["20 of 20 seats left", "All 20 seats are taken", "All 2 seats are taken", "1 of 1 seat left", "The one seat is taken"]);
});

describe("what is typed", () => {
  const zone = "Asia/Jakarta";
  const good = { ...emptyFields("https://meet.example.org/rina"), title: "Reading a plan", description: "Bring one.", date: "2027-01-14", time: "19:00", minutes: "90" };

  test("becomes moments by the mentor's clocks, and back", () => {
    expect(problems(good, zone, +now)).toEqual({});
    const input = toInput({ ...good, topic: "2" }, zone);
    expect(input).toEqual({ title: "Reading a plan", description: "Bring one.", startsAt: "2027-01-14T12:00:00.000Z", endsAt: "2027-01-14T13:30:00.000Z", capacity: 20, link: good.link, topic: 2, course: null });
    expect(toFields({ ...session, meetingUrl: good.link, topicId: null, courseId: 3 }, zone)).toEqual({ ...good, course: "3" });
  });

  test("each field that is wrong says what to do", () => {
    const empty = problems({ ...emptyFields(""), seats: "" }, zone, +now);
    expect(Object.keys(empty).sort()).toEqual(["date", "description", "link", "seats", "time", "title"]);
    expect(problems({ ...good, date: "2027-01-09" }, zone, +now)).toEqual({ date: "This is over already." });
    // It is 19:00 there.
    expect(problems({ ...good, date: "2027-01-10", time: "18:59" }, zone, +now)).toEqual({ time: "This is over already." });
    expect(problems({ ...good, date: "2027-12-31" }, zone, +now)).toEqual({ date: `Pick a day in the next ${limits.groupDaysAhead} days.` });
    for (const seats of ["0", "1.5", "-3", "501", "many"]) expect(problems({ ...good, seats }, zone, +now), seats).toEqual({ seats: "Between 1 and 500." });
    expect(problems({ ...good, link: "my room" }, zone, +now)).toEqual({ link: "This isn't a link. Copy it from the address bar of your call." });
  });

  test("a time that the clocks skip is no time", () => {
    expect(problems({ ...good, date: "2027-03-28", time: "02:30" }, "Europe/Amsterdam", +now)).toEqual({ time: "The clocks skip this time on that day. Pick another one." });
    expect(startOf({ date: "2027-02-31", time: "x" }, zone)).toBeUndefined();
  });

  test("how long it can be", () => {
    expect(lengthChoices.map(({ label }) => label)).toEqual(["30 minutes", "45 minutes", "1 hour", "1 hour 30 minutes", "2 hours", "3 hours"]);
  });
});

test("why it didn't work", () => {
  expect(seatNo("full")).toBe("Someone else was faster: all seats are taken now.");
  expect(seatNo("closed")).toContain("over");
  expect(seatNo("offline")).toContain("Check your connection");
  expect(planNo("slot-taken")).toContain("another session at that time");
  expect(planNo("full")).toContain("have a seat already");
  expect(planNo("too-many")).toContain(`You have ${limits.groupSessionsAhead} group sessions ahead`);
  expect(planNo("too-many", true)).toContain(`changed ${limits.groupMoves} times`);
  expect(planNo("signed-out")).toContain("signed out");
});
