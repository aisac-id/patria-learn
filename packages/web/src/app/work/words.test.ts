import { expect, test } from "vitest";
import { limits } from "../../limits";
import type { Work } from "../../server/work";
import { feedbackProblems, linkProblem, purposeWith, rowOf, workNo } from "./words";

const now = new Date("2027-01-10T12:00Z");
const day = (date: number) => new Date(Date.UTC(2027, 0, date, 12));
const waiting: Work = {
  id: 7,
  student: { id: "wulan", name: "Wulan" },
  link: "https://www.example.org/cards/",
  notes: "Hard.",
  state: "submitted",
  handedInAt: day(7),
  feedback: null,
  reviewedAt: null,
  revision: 1,
  assignment: { id: 5, title: "A page of cards" },
  course: { id: 3, title: "CSS Grid", author: "Rina", authorId: "rina", published: true },
  answers: true,
  open: true,
};
const answered: Work = { ...waiting, state: "needs_revision", feedback: "Try span 2.", reviewedAt: day(9) };

test("a row says what it is to whoever looks", () => {
  expect(rowOf(waiting, now, "student")).toEqual({ id: 7, title: "A page of cards", about: { title: "CSS Grid", href: "/courses/3-css-grid/assignments/5-a-page-of-cards" }, state: "waiting", when: "Handed in 3 days ago", link: { href: waiting.link, label: "example.org/cards" }, notes: { label: "What you said", text: "Hard." }, feedback: undefined });
  expect(rowOf(waiting, now, "mentor")).toMatchObject({ title: "Wulan", about: { title: "A page of cards, in CSS Grid" }, notes: { label: "What Wulan says" } });
  expect(rowOf({ ...waiting, notes: "" }, now, "page")).toMatchObject({ title: "What you handed in", about: undefined, notes: undefined });
  // No link to what readers can't open.
  expect(rowOf({ ...waiting, course: { ...waiting.course, published: false } }, now, "student").about).toEqual({ title: "CSS Grid", href: undefined });
});

test("feedback says who gave it, and when it is about something older", () => {
  expect(rowOf(answered, now, "student")).toMatchObject({ state: "needs-changes", feedback: { label: "Rina", when: "1 day ago", text: "Try span 2." } });
  expect(rowOf(answered, now, "mentor").feedback?.label).toBe("You");
  expect(rowOf({ ...answered, state: "reviewed" }, now, "page").state).toBe("reviewed");
  expect(rowOf({ ...answered, state: "submitted" }, now, "student").feedback?.label).toBe("Rina, about what was there before");
});

test("a request for a session starts with the work, and keeps what was typed", () => {
  const work = { title: "A page of cards", link: "https://example.org/cards" };
  const line = "Look at my work for “A page of cards”: https://example.org/cards";
  expect(purposeWith(work, "", limits.purpose)).toBe(line);
  expect(purposeWith(work, "And my grid?", limits.purpose)).toBe(`${line}\n\nAnd my grid?`);
  // Coming back doesn't add it twice, and nothing that was typed is cut off.
  expect(purposeWith(work, `${line}\n\nAnd my grid?`, limits.purpose)).toBe(`${line}\n\nAnd my grid?`);
  const long = "a".repeat(limits.purpose);
  expect(purposeWith(work, long, limits.purpose)).toBe(long);
  // The longest there can be still fits.
  expect(purposeWith({ title: "a".repeat(limits.assignmentTitle), link: "b".repeat(limits.link) }, "", limits.purpose)).toContain("bbb");
});

test("a field that lacks something says so", () => {
  expect([linkProblem(" "), linkProblem("soon"), linkProblem("example.org/a")]).toEqual(["Paste a link to your work.", "This isn't a link. Copy it from the address bar of the page with your work.", undefined]);
  expect(feedbackProblems({ state: "", feedback: " " })).toEqual({ state: "Say which of the two it is.", feedback: "Write what is good, and what to do next." });
  expect(feedbackProblems({ state: "reviewed", feedback: "Good." })).toEqual({});
});

test("every refusal says that nothing was sent", () => {
  for (const why of ["changed", "closed", "gone", "not-allowed", "invalid", "offline", "signed-out", "blocked", "failed"] as const) for (const side of ["student", "mentor"] as const) expect(workNo(why, side, "Rina")).toMatch(/^Not sent\. /);
  expect(workNo("changed", "mentor", "Wulan")).toBe("Not sent. Wulan handed in something else meanwhile. Close this and look at it first.");
  expect(workNo("gone", "mentor", "Wulan")).toContain("Wulan took it back");
});
