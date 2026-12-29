/** Between what is stored of a mentor's hours and what the kit's editor shows, and what can be chosen beside it. */
import type { DifferentDay, Schedule, TimeRange } from "@patria/platform-kit/parts/schedule-editor";
import { limits } from "../../../limits";
import type { MyHours } from "../../../server/availability";

const timeOf = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** The part of the hours that the editor shows. The same hours always get the same keys, so the server and the browser draw the same. */
export function toSchedule({ timeZone, sessionMinutes, week, days }: MyHours): Schedule {
  const keyed = (day: string, ranges: MyHours["week"][number]): TimeRange[] => ranges.map(({ from, to }, at) => ({ key: `${day}-${at}`, from: timeOf(from), to: timeOf(to) }));
  return {
    timeZone,
    minutes: sessionMinutes,
    week: week.map((ranges, day) => keyed(String(day), ranges)),
    days: days.map(({ date, ranges }): DifferentDay => ({ key: date, date, ranges: keyed(date, ranges) })),
  };
}

/** And back, in the order of the day. */
export function fromSchedule({ timeZone, minutes, week, days }: Schedule): Pick<MyHours, "timeZone" | "sessionMinutes" | "week" | "days"> {
  const plain = (ranges: TimeRange[]) => ranges.map(({ from, to }) => ({ from: minutesOf(from), to: minutesOf(to) })).sort((a, b) => a.from - b.from);
  return { timeZone, sessionMinutes: minutes, week: week.map(plain), days: days.map(({ date, ranges }) => ({ date, ranges: plain(ranges) })) };
}

const many = (amount: number, one: string) => `${amount} ${one}${amount === 1 ? "" : "s"}`;
/** Days and weeks where they fit, or else hours. */
const long = (hours: number) => (hours % 168 === 0 ? many(hours / 168, "week") : hours % 24 === 0 ? many(hours / 24, "day") : many(hours, "hour"));
/** What to choose from, and the one that is set when it isn't one of those. */
const choices = (offered: number[], own: number, label: (amount: number) => string) => [...new Set([...offered, own])].sort((a, b) => a - b).map((amount) => ({ value: String(amount), label: label(amount) }));

export const pauses = (own: number) => choices([0, 5, 10, 15, 30, 45, limits.pauseMinutes], own, (minutes) => (minutes ? many(minutes, "minute") : "No pause"));
export const notices = (own: number) => choices([1, 2, 4, 12, 24, 48, 72, limits.noticeHours], own, long);
export const aheads = (own: number) => choices([7, 14, 30, 60, limits.daysAhead], own, (days) => long(days * 24));
/** As a value that a list can hold: "none" for as many as fit. */
export const asChoice = (most: number | null) => (most === null ? "none" : String(most));
export const fromChoice = (value: string) => (value === "none" ? null : Number(value));
const most = (offered: number[], own: number | null) => [{ value: asChoice(null), label: "As many as fit" }, ...choices(offered, own ?? offered[0]!, (amount) => many(amount, "session"))];
export const perDays = (own: number | null) => most([1, 2, 3, 4, 5, 6, 8, limits.sessionsPerDay], own);
export const perWeeks = (own: number | null) => most([1, 2, 3, 4, 5, 6, 8, 10, 15, 20, limits.sessionsPerWeek], own);

/** With less, there would never be a time to ask for. */
export const aheadProblem = ({ daysAhead, noticeHours }: Pick<MyHours, "daysAhead" | "noticeHours">) => (daysAhead * 24 > noticeHours ? undefined : "This has to be longer than the shortest notice.");
