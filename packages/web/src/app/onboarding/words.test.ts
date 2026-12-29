import { expect, test } from "vitest";
import { goesTo, onboardingNo, wishAt, type Why } from "./words";

test("someone who learns goes on to where they were going, and someone who teaches asks to become a mentor", () => {
  expect(goesTo("learn", "/mentors/abc?slot=1")).toBe("/mentors/abc?slot=1");
  expect(goesTo("teach", "/mentors/abc")).toBe("/become-a-mentor");
  expect([wishAt("/"), wishAt("/become-a-mentor")]).toEqual(["learn", "teach"]);
});

test("every no says that nothing was saved, or to press again", () => {
  const all: Why[] = ["signed-out", "not-allowed", "invalid", "other-site", "blocked", "failed"];
  for (const why of all) expect(onboardingNo(why), why).toMatch(/^Not saved\./);
  expect(onboardingNo("offline")).toContain("press the button again");
});
