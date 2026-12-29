import { expect, test } from "vitest";
import { limits } from "../../limits";
import { assignmentNo, dueAfter, placeSaid, problems, theEnd, toInput } from "./words";

const chapters = [{ id: 1, lessons: [{ id: 11 }, { id: 12 }] }, { id: 2, lessons: [{ id: 21 }] }];
const chapter = (id: number) => ({ id, title: "x" });
const all = [{ id: 1, chapter: chapter(1) }, { id: 2, chapter: chapter(2) }, { id: 3, chapter: null }];

test("a lesson is followed by the assignments of its chapter once that is read, and the last one also by those at the end", () => {
  expect([11, 12, 21, 99].map((lesson) => dueAfter(all, chapters, lesson).map(({ id }) => id))).toEqual([[], [1], [2, 3], []]);
});

test("where it comes, in words", () => {
  expect([placeSaid({ title: "Rows" }), placeSaid(null)]).toEqual(["After the chapter “Rows”", "At the end of the course"]);
});

test("what is typed becomes what the server takes, and a field that lacks something says so", () => {
  expect(toInput({ title: "A", instructions: "B", chapter: "7" })).toEqual({ title: "A", instructions: "B", chapter: 7 });
  expect(toInput({ title: "A", instructions: "B", chapter: theEnd }).chapter).toBeNull();
  expect(problems({ title: " ", instructions: "\n", chapter: theEnd })).toEqual({ title: "Give it a title.", instructions: "Say what to build." });
  expect(problems({ title: "A", instructions: "B", chapter: theEnd })).toEqual({});
});

test("every refusal says that nothing was saved, and what to do", () => {
  const whys = ["changed", "gone", "too-many", "invalid", "not-allowed", "signed-out", "offline", "blocked", "failed"] as const;
  const said = whys.map(assignmentNo);
  expect(new Set(said).size).toBe(whys.length);
  for (const each of said) expect(each).toMatch(/^Not saved\. /);
  expect(assignmentNo("too-many")).toContain(String(limits.assignmentsPerCourse));
});
