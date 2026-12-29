import { expect, test } from "vitest";
import type { Question } from "../../server/questions";
import { questionNo, rightsOn, rowOf } from "./words";

const now = new Date("2027-01-10T12:00Z");
const day = (date: number) => new Date(Date.UTC(2027, 0, date, 12));
const waiting: Question = {
  id: 7,
  asker: { id: "wulan", name: "Wulan" },
  text: "Why?",
  at: day(7),
  answer: null,
  answeredAt: null,
  hiddenAt: null,
  hiddenByAdmin: false,
  lesson: { id: 9, title: "Areas" },
  course: { id: 3, title: "CSS Grid", author: "Rina", authorId: "rina" },
};
const answered = { ...waiting, answer: "Because.", answeredAt: day(9) };

test("a row says who asked, what was answered, and why not everyone sees it", () => {
  expect(rowOf(waiting, now)).toEqual({ id: 7, name: "Wulan", when: "3 days ago", text: "Why?", about: undefined, answer: undefined, state: "waiting" });
  expect(rowOf(answered, now, true)).toMatchObject({ about: { title: "Areas, in CSS Grid", href: "/courses/3-css-grid/9-areas#questions" }, answer: { name: "Rina", when: "1 day ago", text: "Because." }, state: undefined });
  expect([rowOf({ ...waiting, hiddenAt: now }, now).state, rowOf({ ...answered, hiddenAt: now }, now).state]).toEqual(["hidden", "hidden"]);
});

test("each sees only the buttons the server would let them press", () => {
  const may = (question: Question, id?: string, isAdmin = false, answers = true) =>
    Object.entries(rightsOn(question, id ? { id, isAdmin } : undefined, answers)).filter(([, yes]) => yes).map(([what]) => what);
  expect([may(waiting), may(waiting, "tono"), may(waiting, "wulan"), may(waiting, "rina"), may(waiting, "sari", true)]).toEqual([[], [], ["takeBack"], ["answer", "hide"], ["hide"]]);
  expect([may(answered), may(answered, "wulan"), may(answered, "rina"), may(answered, "rina", false, false)]).toEqual([[], [], ["answer", "hide"], ["hide"]]);
  const hidden = { ...answered, hiddenAt: now };
  expect([may(hidden, "wulan"), may(hidden, "rina"), may(hidden, "sari", true)]).toEqual([[], ["show"], ["show"]]);
  expect([may({ ...hidden, hiddenByAdmin: true }, "rina"), may({ ...hidden, hiddenByAdmin: true }, "sari", true)]).toEqual([[], ["show"]]);
  // A course that no member wrote belongs to nobody, also not to a visitor.
  expect(may({ ...waiting, course: { ...waiting.course, authorId: null } })).toEqual([]);
});

test("every refusal says what to do", () => {
  const all = ["too-many", "closed", "changed", "gone", "not-allowed", "invalid", "offline", "signed-out", "blocked", "failed"] as const;
  expect(new Set(all.map(questionNo)).size).toBe(all.length);
});
