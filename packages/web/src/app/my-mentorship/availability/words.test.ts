import { expect, test } from "vitest";
import type { MyHours } from "../../../server/availability";
import { aheadProblem, aheads, asChoice, fromChoice, fromSchedule, notices, pauses, perDays, perWeeks, toSchedule } from "./words";

const hours: MyHours = {
  timeZone: "Asia/Jakarta",
  sessionMinutes: 45,
  pauseMinutes: 15,
  noticeHours: 24,
  daysAhead: 30,
  perDay: null,
  perWeek: null,
  week: [[{ from: 1140, to: 1440 }], [], [{ from: 0, to: 65 }, { from: 600, to: 660 }], [], [], [], []],
  days: [{ date: "2027-01-14", ranges: [] }, { date: "2027-02-01", ranges: [{ from: 545, to: 600 }] }],
};

test("hours come back from the editor as they went in, until midnight and off the quarters too", () => {
  const shown = toSchedule(hours);
  expect(shown.week[0]).toEqual([{ key: "0-0", from: "19:00", to: "24:00" }]);
  expect(shown.week[2]!.map(({ from, to }) => [from, to])).toEqual([["00:00", "01:05"], ["10:00", "11:00"]]);
  expect(shown.days.map(({ date, ranges }) => [date, ranges.map(({ from }) => from)])).toEqual([["2027-01-14", []], ["2027-02-01", ["09:05"]]]);
  const { timeZone, sessionMinutes, week, days } = hours;
  expect(fromSchedule(shown)).toEqual({ timeZone, sessionMinutes, week, days });
});

test("every key is there once, and the hours of a day are sent in order", () => {
  const shown = toSchedule(hours);
  const keys = [...shown.week.flat(), ...shown.days, ...shown.days.flatMap((day) => day.ranges)].map(({ key }) => key);
  expect(new Set(keys).size).toBe(keys.length);
  shown.week[2]!.reverse();
  expect(fromSchedule(shown).week[2]).toEqual(hours.week[2]);
});

test("the choices are said in the largest unit that fits, and one that is set stays", () => {
  expect(pauses(15).map(({ label }) => label)).toEqual(["No pause", "5 minutes", "10 minutes", "15 minutes", "30 minutes", "45 minutes", "60 minutes"]);
  expect(notices(24).map(({ label }) => label)).toEqual(["1 hour", "2 hours", "4 hours", "12 hours", "1 day", "2 days", "3 days", "1 week"]);
  expect(aheads(30).map(({ label }) => label)).toEqual(["1 week", "2 weeks", "30 days", "60 days", "90 days"]);
  expect(notices(36)[5]).toEqual({ value: "36", label: "36 hours" });
  expect(pauses(1)[1]).toEqual({ value: "1", label: "1 minute" });
});

test("the most sessions can be none at all, and one that isn't offered stays", () => {
  expect(perDays(null).slice(0, 3)).toEqual([{ value: "none", label: "As many as fit" }, { value: "1", label: "1 session" }, { value: "2", label: "2 sessions" }]);
  expect(perDays(7).map(({ value }) => value)).toEqual(["none", "1", "2", "3", "4", "5", "6", "7", "8", "10"]);
  expect(perWeeks(null).at(-1)).toEqual({ value: "30", label: "30 sessions" });
  for (const own of [null, 1, 30]) expect(fromChoice(asChoice(own))).toBe(own);
});

test("how far ahead has to be longer than the notice", () => {
  expect(aheadProblem({ daysAhead: 7, noticeHours: 168 })).toBe("This has to be longer than the shortest notice.");
  expect(aheadProblem({ daysAhead: 7, noticeHours: 167 })).toBeUndefined();
});
