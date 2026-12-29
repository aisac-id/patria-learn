import { expect, test } from "vitest";
import { limits } from "../../limits";
import { aheadWords, deleteNo, toFields, wrong } from "./words";

const settings = { roleNow: "CS student", goals: "", github: "github.com/wulan", linkedin: "", portfolio: " ", wantsMail: true, revision: 3, timeZone: "Asia/Jakarta", topics: [{ id: 2, name: "Backend" }] };

test("the fields hold the numbers of the topics, and no revision", () => {
  const { revision: _, ...rest } = settings;
  expect(toFields(settings)).toEqual({ ...rest, topics: [2] });
});

test("a link may be left out, and otherwise it has to be one", () => {
  const fields = toFields(settings);
  expect(wrong(fields)).toEqual({});
  expect(Object.keys(wrong({ ...fields, github: "wulan", linkedin: "javascript:alert(1)", portfolio: `https://example.org/${"a".repeat(limits.link)}` }))).toEqual(["github", "linkedin", "portfolio"]);
});

test("says what others still count on", () => {
  expect([[0, 0], [1, 0], [2, 1], [0, 3]].map(([sessions, group]) => aheadWords({ sessions: sessions!, group: group! }))).toEqual([undefined, "You have 1 session ahead.", "You have 2 sessions and 1 group session ahead.", "You have 3 group sessions ahead."]);
});

test("says only that nothing was deleted when that is known", () => {
  expect(deleteNo("offline")).toContain("can't tell");
  for (const why of ["signed-out", "other-site", "failed", "blocked", "invalid"] as const) expect(deleteNo(why)).toMatch(/^Nothing was deleted/);
});
