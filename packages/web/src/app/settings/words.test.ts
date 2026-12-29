import { expect, test } from "vitest";
import { limits } from "../../limits";
import { toFields, wrong } from "./words";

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
