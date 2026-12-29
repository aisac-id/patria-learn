/**
 * Which times of a mentor a student can ask for. It reads no clock and no database, so every case can be tested.
 * The rules: docs/decisions/019-mentorship-booking.md, "Which times are slots".
 */
import { dateAt, momentOf, offsetAt } from "../time-zone";

/** In minutes after midnight. A range ends at 1440 when it lasts until midnight. */
export type Range = { from: number; to: number };
export type Hours = {
  /** Such as "Asia/Jakarta". The ranges and the dates are meant in it. */
  timeZone: string;
  /** How long a session is, and the pause between two. */
  sessionMinutes: number;
  pauseMinutes: number;
  /** The shortest notice, and how far ahead someone can ask. */
  noticeHours: number;
  daysAhead: number;
  /** The most sessions in one of the mentor's days, and in one of their weeks, Monday to Sunday. Null: as many as fit. */
  perDay: number | null;
  perWeek: number | null;
  /** Seven lists, Monday first. */
  week: Range[][];
  /** The days that differ, by their date, such as "2027-01-14". Without a range it is a day off. */
  days: ReadonlyMap<string, Range[]>;
};
export type Slot = { startsAt: Date; endsAt: Date };
type Asked = {
  now: Date;
  /** Only the slots that start from here on, and before `to`. */
  from?: Date;
  to?: Date;
  /** What holds a time already. */
  busy?: Slot[];
  /** When the sessions start that count for the most in a day and in a week. */
  counted?: Date[];
};

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

export function freeSlots(hours: Hours, { now, from = now, to, busy = [], counted = [] }: Asked): Slot[] {
  const { timeZone, sessionMinutes, pauseMinutes, perDay, perWeek, week, days } = hours;
  const first = Math.max(from.getTime(), now.getTime() + hours.noticeHours * hour);
  const last = Math.min(to ? to.getTime() - 1 : Infinity, now.getTime() + hours.daysAhead * day);
  if (!(first <= last)) return [];
  const pause = pauseMinutes * minute;
  const free = (start: number, end: number) => busy.every(({ startsAt, endsAt }) => endsAt.getTime() + pause <= start || end + pause <= startsAt.getTime());
  const dates = counted.map((start) => dateAt(timeZone, start.getTime()));
  const full = (date: string) =>
    (perDay !== null && dates.filter((other) => other === date).length >= perDay) || (perWeek !== null && dates.filter((other) => mondayOf(other) === mondayOf(date)).length >= perWeek);

  const found: Slot[] = [];
  const end = dateAt(timeZone, last);
  for (let date = dateAt(timeZone, first); date <= end; date = nextDate(date)) {
    if (full(date)) continue;
    for (const range of joined(days.get(date) ?? week[weekdayOf(date)]!)) {
      for (let at = range.from; at + sessionMinutes <= range.to; at += sessionMinutes + pauseMinutes) {
        const start = momentOf(timeZone, date, at);
        // The clocks skip this time on this day.
        if (start === undefined || start < first || start > last) continue;
        const stop = start + sessionMinutes * minute;
        // The clocks went forward during it, so on them it ends later than the range does.
        if (stop + offsetAt(timeZone, stop) * minute > Date.parse(date) + range.to * minute) continue;
        if (free(start, stop)) found.push({ startsAt: new Date(start), endsAt: new Date(stop) });
      }
    }
  }
  return found;
}

/** Monday is 0. */
const weekdayOf = (date: string) => (new Date(Date.parse(date)).getUTCDay() + 6) % 7;
const mondayOf = (date: string) => new Date(Date.parse(date) - weekdayOf(date) * day).toISOString().slice(0, 10);
const nextDate = (date: string) => new Date(Date.parse(date) + day).toISOString().slice(0, 10);

/** In order, and two that overlap as one. Two that only touch stay two: the second one starts with a slot of its own. */
function joined(ranges: Range[]) {
  const all: Range[] = [];
  for (const range of [...ranges].sort((a, b) => a.from - b.from)) {
    const before = all.at(-1);
    if (before && range.from < before.to) before.to = Math.max(before.to, range.to);
    else all.push({ ...range });
  }
  return all;
}
