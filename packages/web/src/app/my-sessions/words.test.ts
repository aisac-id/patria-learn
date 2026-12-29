import { expect, test } from "vitest";
import type { Booked } from "../../server/booking-states";
import { changeNo, reviewNo, rowOf, stepsPath, waitingFor } from "./words";

const session: Booked = {
  id: 7,
  revision: 1,
  status: "confirmed",
  startsAt: new Date("2027-01-14T12:00Z"),
  endsAt: new Date("2027-01-14T12:30Z"),
  kind: null,
  purpose: "My grid",
  link: "https://meet.example.org/rina",
  note: "Bring your code",
  reason: "",
  notes: "",
  review: null,
  about: null,
  cancelledBy: null,
  movedBy: null,
  movedFrom: null,
  moves: 0,
  missedAt: null,
  pickedBy: "student",
  mentor: { id: "rina", name: "Rina" },
  student: { id: "wulan", name: "Wulan" },
  course: { id: 3, title: "CSS Grid" },
  lesson: null,
  shown: true,
};
const before = new Date("2027-01-14T11:59Z");
const row = (more: Partial<Booked> = {}, side: "student" | "mentor" = "student", now = before) => rowOf({ ...session, ...more }, side, "Asia/Jakarta", now);
const notes = (...from: Parameters<typeof row>) => row(...from).notes!.map(({ label, text }) => `${label}: ${text}`);

test("a session says which of the mentor's offers it is, when it is one", () => {
  expect([row().kind, row({ kind: "Code review" }).kind]).toEqual([undefined, "Code review"]);
});

test("each of the two reads the other's name, in their own time zone", () => {
  expect(row()).toEqual({
    id: 7,
    state: "confirmed",
    person: { name: "Rina", href: "/mentors/rina" },
    day: "Thursday, 14 January 2027",
    time: "19:00 to 19:30",
    purpose: "My grid",
    notes: [
      { label: "About the course", text: "CSS Grid", href: "/courses/3-css-grid" },
      { label: "Note from Rina", text: "Bring your code" },
    ],
    callHref: "https://meet.example.org/rina",
    calendarHref: "/api/mentorship/bookings/7/calendar.ics",
  });
  expect(row({}, "mentor")).toMatchObject({ person: { name: "Wulan", href: undefined }, notes: [{}, { label: "Your note" }] });
  // A lesson says its course too.
  expect(row({ lesson: { id: 9, title: "Named areas" } }).notes![0]).toEqual({ label: "About the lesson", text: "Named areas, in CSS Grid", href: "/courses/3-css-grid/9-named-areas" });
  // Their page answers 404 then.
  expect(row({ shown: false }).person.href).toBeUndefined();
});

test("the call and the calendar file are there until the session ends", () => {
  const links = (from: ReturnType<typeof row>) => [Boolean(from.callHref), Boolean(from.calendarHref)];
  expect(links(row({}, "student", new Date("2027-01-14T12:29Z")))).toEqual([true, true]);
  expect(links(row({}, "student", session.endsAt))).toEqual([false, false]);
  expect(links(row({ status: "pending", link: "" }))).toEqual([false, false]);
  expect(links(row({ link: "" }))).toEqual([false, true]);
});

test("a request that nobody answered before it started says so", () => {
  expect(row({ status: "pending" }).state).toBe("pending");
  expect(row({ status: "pending" }, "mentor", session.startsAt).state).toBe("not-answered");
});

test("both read what the mentor wrote down about the call", () => {
  const noted = { status: "completed", notes: "1. Name the areas\n2. Then the gaps", note: "", course: null } as const;
  for (const side of ["student", "mentor"] as const) expect(notes(noted, side)).toEqual(["Notes of the session: 1. Name the areas\n2. Then the gaps"]);
});

test("both read what the student said about it, and whether an admin hid it", () => {
  const review = { comment: "My grid holds now.", tags: ["Clear explanation", "Encouraging"], hiddenAt: null };
  const done = { status: "completed", note: "", course: null, review } as const;
  expect(notes(done)).toEqual(["Your review: Clear explanation · Encouraging\nMy grid holds now."]);
  expect(notes({ ...done, review: { ...review, tags: [] } }, "mentor")).toEqual(["What Wulan wrote about it: My grid holds now."]);
  expect(notes({ ...done, review: { ...review, comment: "", hiddenAt: before } })).toEqual(["Your review, hidden by an admin: Clear explanation · Encouraging"]);
  expect([reviewNo("changed"), reviewNo("offline")]).toEqual(["Not published. You wrote about this session before.", changeNo("offline")]);
});

test("one that the student missed says so to both, and to the student what they can do", () => {
  const missed = { missedAt: session.endsAt, note: "", course: null };
  expect([row(missed).state, row(missed, "mentor").state, row({ ...missed, status: "completed" }).state]).toEqual(["missed", "missed", "completed"]);
  expect(notes(missed)).toEqual(["Rina marked it as missed: If you were there, tell them. They can still change it."]);
  expect(notes(missed, "mentor")).toEqual([]);
});

test("who cancelled, and why", () => {
  const cancelled = { status: "cancelled", note: "", course: null, reason: "I'm ill" } as const;
  expect(notes({ ...cancelled, cancelledBy: "wulan" })).toEqual(["Why you cancelled: I'm ill"]);
  expect(notes({ ...cancelled, cancelledBy: "wulan" }, "mentor")).toEqual(["Why Wulan cancelled: I'm ill"]);
  expect(notes({ ...cancelled, cancelledBy: "rina" })).toEqual(["Why Rina cancelled: I'm ill"]);
});

test("a student reads that the mentor can't confirm now, not why, and only while it waits", () => {
  const waits = { status: "pending", note: "", course: null, shown: false } as const;
  expect(notes(waits)).toEqual(["No answer yet: Rina can't confirm sessions now. You can cancel this one and ask another mentor."]);
  expect(notes({ ...waits, shown: true })).toEqual([]);
  expect(notes(waits, "mentor")).toEqual([]);
  expect(notes(waits, "student", session.startsAt)).toEqual([]);
  expect(notes({ ...waits, status: "confirmed" })).toEqual([]);
});

test("who moved it, when it was before, and whose turn it is", () => {
  const moved = { note: "", course: null, status: "pending", movedFrom: new Date("2027-01-12T03:00Z") } as const;
  const before = "It was on Tuesday, 12 January 2027, 10:00 to 10:30.";
  const byMentor = { ...moved, movedBy: "rina", pickedBy: "mentor" } as const;
  expect(notes(byMentor)).toEqual([`Rina moved it: ${before} Say whether the new time suits you.`]);
  expect(notes(byMentor, "mentor")).toEqual([`You moved it: ${before}`]);
  const byStudent = { ...moved, movedBy: "wulan", pickedBy: "student" } as const;
  expect(notes(byStudent)).toEqual([`You moved it: ${before}`]);
  expect(notes(byStudent, "mentor")).toEqual([`Wulan moved it: ${before} Say whether the new time suits you.`]);
  // Nobody is asked for a yes that can't be given.
  for (const more of [{ status: "confirmed" }, { shown: false }] as const) expect(notes({ ...byMentor, ...more })[0]).toBe(`Rina moved it: ${before}`);
  expect(notes(byMentor, "student", session.startsAt)[0]).toBe(`Rina moved it: ${before}`);
});

test("what the sessions ahead wait for", () => {
  const [asked, moved, confirmed] = [{ status: "pending", pickedBy: "student" }, { status: "pending", pickedBy: "mentor" }, { status: "confirmed", pickedBy: "mentor" }] as const;
  expect(waitingFor([])).toBeUndefined();
  expect(waitingFor([confirmed])).toBeUndefined();
  expect(waitingFor([confirmed, asked])).toMatch(/^Your mentor confirms/);
  expect(waitingFor([asked, moved])).toMatch(/^A mentor moved/);
});

test("each no has its own words", () => {
  const all = ["changed", "gone", "not-allowed", "invalid", "offline", "signed-out", "blocked", "failed"] as const;
  expect(new Set(all.map(changeNo)).size).toBe(all.length);
});

test("the address has only what isn't the usual", () => {
  expect([stepsPath("/my-sessions", {}), stepsPath("/my-sessions", { ahead: 1, past: 2 }), stepsPath("/my-mentorship", { ahead: 3, past: 2 })]).toEqual(["/my-sessions", "/my-sessions?past=2", "/my-mentorship?ahead=3&past=2"]);
});

test("what a student says about themselves becomes a line, a text and named links, without the empty ones", () => {
  const about = { roleNow: "CS student", goals: "A first job", github: "https://github.com/wulan", linkedin: "", portfolio: "https://wulan.example" };
  expect(row({ about }, "mentor").about).toEqual({ role: "CS student", goals: "A first job", links: [{ label: "GitHub", href: about.github }, { label: "Portfolio", href: about.portfolio }] });
  expect(row({}, "mentor").about).toBeUndefined();
});
