import { expect, test } from "vitest";
import { hideNo, setupSteps } from "./setup";

const none = { page: false, topic: false, hours: false, open: false, course: false };
const left = (setup: Partial<typeof none>) => setupSteps({ ...none, ...setup }).filter(({ done }) => !done).map(({ label }) => label);

test("each step leads to where it is done, and a course isn't needed", () => {
  expect(setupSteps(none).map(({ href, optional }) => [href, optional ?? false])).toEqual([
    ["/my-mentorship/profile", false],
    ["/my-mentorship/availability", false],
    ["/my-mentorship/profile", false],
    ["/my-courses/new", true],
  ]);
  expect(left({})).toEqual(["Make my mentor page", "Say when I have time", "Open for new sessions", "Write a course"]);
  expect(left({ page: true, topic: true, hours: true, open: true, course: true })).toEqual([]);
});

test("a page without a topic isn't done, and says what is missing", () => {
  expect(left({ page: true, hours: true, open: true, course: true })).toEqual(["Pick a topic on my mentor page"]);
});

test("a list that couldn't be put away says that it is still there", () => {
  for (const why of ["offline", "signed-out", "failed"] as const) expect(hideNo(why)).toContain("still here");
});
