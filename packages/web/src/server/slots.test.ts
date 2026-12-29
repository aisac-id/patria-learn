import { describe, expect, test } from "vitest";
import { dateAt, momentOf } from "../time-zone";
import { freeSlots, type Hours, type Range, type Slot } from "./slots";

const at = (text: string) => new Date(text);
/** "19:00-21:00 22:00-24:00" */
const ranges = (text: string): Range[] =>
  text
    .split(" ")
    .filter(Boolean)
    .map((one) => {
      const [from, to] = one.split("-").map((time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
      return { from: from!, to: to! };
    });
const never = Array.from({ length: 7 }, () => "");
/** A mentor's hours in words: `week` from Monday on, `days` by date. */
const hours = ({ week = never, days = {}, ...more }: Partial<Omit<Hours, "week" | "days">> & { week?: string[]; days?: Record<string, string> } = {}): Hours => ({
  timeZone: "UTC",
  sessionMinutes: 30,
  pauseMinutes: 15,
  noticeHours: 1,
  daysAhead: 90,
  perDay: null,
  perWeek: null,
  ...more,
  week: week.map(ranges),
  days: new Map(Object.entries(days).map(([date, text]) => [date, ranges(text)])),
});
/** When each one starts, in UTC, without the seconds. */
const starts = (slots: Slot[]) => slots.map(({ startsAt }) => startsAt.toISOString().slice(0, 16));
const every = (text: string) => Array.from({ length: 7 }, () => text);

// 4 January 2027 is a Monday.
const monday = at("2027-01-04T00:00Z");
const week = (from: string) => ({ now: monday, from: at(from), to: new Date(at(from).getTime() + 7 * 86_400_000) });

describe("the hours of a week", () => {
  test("Monday, 19:00 to 21:00 gives 19:00, 19:45 and 20:30, each 30 minutes long", () => {
    const slots = freeSlots(hours({ week: ["19:00-21:00", "", "", "", "", "", ""] }), week("2027-01-04T00:00Z"));
    expect(starts(slots)).toEqual(["2027-01-04T19:00", "2027-01-04T19:45", "2027-01-04T20:30"]);
    for (const { startsAt, endsAt } of slots) expect(endsAt.getTime() - startsAt.getTime()).toBe(30 * 60_000);
  });

  test.each([
    [30, 0, "19:00-20:00", ["19:00", "19:30"]],
    [60, 15, "19:00-21:00", ["19:00"]],
    [60, 0, "19:00-21:00", ["19:00", "20:00"]],
    [45, 60, "08:10-10:40", ["08:10", "09:55"]],
    // The last one has to end inside the range, the pause after it doesn't.
    [30, 15, "19:00-19:30", ["19:00"]],
    [30, 15, "19:00-19:29", []],
    // Until midnight, and from midnight on.
    [60, 0, "22:30-24:00 00:00-01:00", ["00:00", "22:30"]],
  ])("%i minutes with a pause of %i in %s", (sessionMinutes, pauseMinutes, text, times) => {
    const slots = freeSlots(hours({ sessionMinutes, pauseMinutes, week: ["", text, "", "", "", "", ""] }), week("2027-01-04T00:00Z"));
    expect(starts(slots)).toEqual(times.map((time) => `2027-01-05T${time}`));
  });

  test("the week starts on Monday, and each day has its own hours", () => {
    const all = freeSlots(hours({ week: ["01:00-01:30", "02:00-02:30", "03:00-03:30", "04:00-04:30", "05:00-05:30", "06:00-06:30", "07:00-07:30"], noticeHours: 1 }), week("2027-01-04T00:00Z"));
    expect(starts(all)).toEqual([1, 2, 3, 4, 5, 6, 7].map((day) => `2027-01-${String(day + 3).padStart(2, "0")}T0${day}:00`));
  });

  test("hours that overlap or are there twice count once, and two that only touch each start with a slot", () => {
    const of = (text: string) => starts(freeSlots(hours({ week: [text, "", "", "", "", "", ""] }), week("2027-01-04T00:00Z"))).map((start) => start.slice(11));
    const once = ["10:00", "10:45", "11:30"];
    expect(of("10:00-12:00")).toEqual(once);
    for (const text of ["10:00-12:00 10:00-12:00", "11:00-12:00 10:00-11:30", "10:00-12:00 10:30-11:00"]) expect(of(text), text).toEqual(once);
    expect(of("10:00-11:00 11:00-12:00")).toEqual(["10:00", "11:00"]);
  });

  test("the hours it was given are left as they are", () => {
    const given = hours({ week: ["11:00-12:00 10:00-11:30", "", "", "", "", "", ""] });
    const before = structuredClone(given);
    freeSlots(given, week("2027-01-04T00:00Z"));
    expect(given).toEqual(before);
  });
});

describe("the days that differ", () => {
  test("a day off has none, and other hours replace those of the week. The days around it stay", () => {
    const slots = freeSlots(hours({ week: every("10:00-10:30"), days: { "2027-01-05": "", "2027-01-06": "15:00-15:30 08:00-08:30" } }), { ...week("2027-01-04T00:00Z"), to: at("2027-01-08T00:00Z") });
    expect(starts(slots)).toEqual(["2027-01-04T10:00", "2027-01-06T08:00", "2027-01-06T15:00", "2027-01-07T10:00"]);
  });

  test("the date is the mentor's, not the one in UTC", () => {
    // Wednesday 02:00 in Jakarta is still Tuesday in UTC.
    const jakarta = hours({ timeZone: "Asia/Jakarta", days: { "2027-01-06": "02:00-02:30" } });
    expect(starts(freeSlots(jakarta, week("2027-01-04T00:00Z")))).toEqual(["2027-01-05T19:00"]);
  });
});

describe("time zones", () => {
  test.each([
    ["Asia/Jakarta", "2027-01-04T12:00"],
    ["Asia/Kathmandu", "2027-01-04T13:15"],
    ["America/New_York", "2027-01-05T00:00"],
    ["Pacific/Kiritimati", "2027-01-04T05:00"],
    ["UTC", "2027-01-04T19:00"],
  ])("Monday 19:00 in %s is %s in UTC", (timeZone, start) => {
    const mentor = hours({ timeZone, week: ["19:00-19:30", "", "", "", "", "", ""] });
    expect(starts(freeSlots(mentor, { ...week("2027-01-04T00:00Z"), to: at("2027-01-08T00:00Z") }))).toEqual([start]);
  });

  test("the days on both sides of UTC's are looked at", () => {
    // From Monday 23:00 to Tuesday 01:00 in UTC: in Kiritimati that is Tuesday, 13:00 to 15:00, and on Midway Monday, 12:00 to 14:00.
    const asked = { now: at("2027-01-01T00:00Z"), from: at("2027-01-04T23:00Z"), to: at("2027-01-05T01:00Z") };
    for (const timeZone of ["Pacific/Kiritimati", "Pacific/Midway"]) {
      const slots = freeSlots(hours({ timeZone, sessionMinutes: 60, pauseMinutes: 0, week: every("00:00-24:00") }), asked);
      expect(starts(slots), timeZone).toEqual(["2027-01-04T23:00", "2027-01-05T00:00"]);
    }
  });

  // New York goes forward on 14 March 2027 at 02:00, and back on 7 November 2027 at 02:00.
  const newYork = (more: Parameters<typeof hours>[0]) => hours({ timeZone: "America/New_York", ...more });

  test("when the clocks change, 19:00 stays 19:00 for the mentor", () => {
    const slots = freeSlots(newYork({ week: ["", "", "", "", "", "19:00-19:30", "19:00-19:30"] }), { now: at("2027-03-10T00:00Z"), to: at("2027-03-16T00:00Z") });
    // Saturday in winter time, Sunday in summer time.
    expect(starts(slots)).toEqual(["2027-03-14T00:00", "2027-03-14T23:00"]);
    const back = freeSlots(newYork({ week: ["", "", "", "", "", "19:00-19:30", "19:00-19:30"] }), { now: at("2027-11-05T00:00Z"), to: at("2027-11-09T00:00Z") });
    expect(starts(back)).toEqual(["2027-11-06T23:00", "2027-11-08T00:00"]);
  });

  test("a time that the clocks skip gives no slot", () => {
    const slots = freeSlots(newYork({ sessionMinutes: 30, pauseMinutes: 0, days: { "2027-03-14": "01:00-04:00" } }), { now: at("2027-03-10T00:00Z") });
    // 01:00 and 01:30 in winter time, no 02:00 and no 02:30, then 03:00 and 03:30 in summer time.
    expect(starts(slots)).toEqual(["2027-03-14T06:00", "2027-03-14T06:30", "2027-03-14T07:00", "2027-03-14T07:30"]);
  });

  test("a session during which the clocks go forward has to end inside the range on them too", () => {
    const asked = { now: at("2027-03-10T00:00Z") };
    const of = (text: string) => starts(freeSlots(newYork({ sessionMinutes: 60, pauseMinutes: 0, days: { "2027-03-14": text } }), asked));
    // 01:30 and an hour is 03:30 on that day.
    expect(of("01:30-03:00")).toEqual([]);
    expect(of("01:30-03:30")).toEqual(["2027-03-14T06:30"]);
  });

  test("a time that comes twice gives the first, once", () => {
    const slots = freeSlots(newYork({ sessionMinutes: 30, pauseMinutes: 0, days: { "2027-11-07": "00:30-02:30" } }), { now: at("2027-11-05T00:00Z") });
    // 00:30, 01:00 and 01:30 in summer time, 02:00 in winter time.
    expect(starts(slots)).toEqual(["2027-11-07T04:30", "2027-11-07T05:00", "2027-11-07T05:30", "2027-11-07T07:00"]);
  });

  test("the slots come in order and each time once, all year, also where the clocks change", () => {
    for (const timeZone of ["America/New_York", "Europe/London", "Australia/Lord_Howe", "Africa/Casablanca", "America/Santiago"]) {
      const mentor = hours({ timeZone, sessionMinutes: 45, pauseMinutes: 0, week: every("00:00-24:00") });
      for (let month = 0; month < 12; month += 2) {
        const slots = freeSlots(mentor, { now: new Date(Date.UTC(2027, month, 1)) });
        expect(slots.length).toBeGreaterThan(60 * 30);
        for (const [index, slot] of slots.entries()) if (index) expect(slot.startsAt.getTime(), `${timeZone} ${slot.startsAt.toISOString()}`).toBeGreaterThan(slots[index - 1]!.startsAt.getTime());
      }
    }
  });
});

describe("too soon, too far ahead, and booked", () => {
  const allDay = hours({ sessionMinutes: 60, pauseMinutes: 0, week: every("00:00-24:00"), noticeHours: 24, daysAhead: 2 });

  test("the shortest notice and how far ahead both count from now, to the minute", () => {
    expect(starts(freeSlots(allDay, { now: at("2027-01-04T10:00Z") })).at(0)).toBe("2027-01-05T10:00");
    expect(starts(freeSlots(allDay, { now: at("2027-01-04T10:00:01Z") })).at(0)).toBe("2027-01-05T11:00");
    expect(starts(freeSlots(allDay, { now: at("2027-01-04T10:00Z") })).at(-1)).toBe("2027-01-06T10:00");
    expect(starts(freeSlots(allDay, { now: at("2027-01-04T09:59Z") })).at(-1)).toBe("2027-01-06T09:00");
    expect(freeSlots(allDay, { now: at("2027-01-04T10:00Z") })).toHaveLength(25);
    // As far ahead as the notice: only that one moment is left. Less far: none.
    expect(freeSlots({ ...allDay, daysAhead: 1 }, { now: at("2027-01-04T10:00Z") })).toHaveLength(1);
    expect(freeSlots({ ...allDay, noticeHours: 49 }, { now: at("2027-01-04T10:00Z") })).toEqual([]);
  });

  test("what is asked for can only make it fewer: from the start on, and before the end", () => {
    const now = at("2027-01-04T10:00Z");
    expect(starts(freeSlots(allDay, { now, from: at("2027-01-05T12:00Z"), to: at("2027-01-05T14:00Z") }))).toEqual(["2027-01-05T12:00", "2027-01-05T13:00"]);
    expect(freeSlots(allDay, { now, from: at("1970-01-01T00:00Z"), to: at("9999-12-31T00:00Z") })).toHaveLength(25);
    for (const [from, to] of [["2027-01-06T00:00Z", "2027-01-05T00:00Z"], ["2027-01-05T12:00Z", "2027-01-05T12:00Z"], ["2028-01-01T00:00Z", "2028-02-01T00:00Z"], ["2026-01-01T00:00Z", "2026-02-01T00:00Z"]]) {
      expect(freeSlots(allDay, { now, from: at(from!), to: at(to!) }), `${from} ${to}`).toEqual([]);
    }
  });

  test("a time closer to a booked one than the pause isn't free, before it and after it", () => {
    const mentor = hours({ sessionMinutes: 30, pauseMinutes: 15, days: { "2027-01-05": "08:00-12:00" } });
    const free = (...busy: [string, string][]) => starts(freeSlots(mentor, { now: monday, busy: busy.map(([from, to]) => ({ startsAt: at(`2027-01-05T${from}Z`), endsAt: at(`2027-01-05T${to}Z`) })) })).map((start) => start.slice(11));
    expect(free()).toEqual(["08:00", "08:45", "09:30", "10:15", "11:00"]);
    expect(free(["09:30", "10:00"])).toEqual(["08:00", "08:45", "10:15", "11:00"]);
    // From before the length was changed: it lies across two.
    expect(free(["09:00", "10:00"])).toEqual(["08:00", "10:15", "11:00"]);
    // Exactly the pause away is far enough, and a minute less isn't.
    expect(free(["09:30", "10:01"])).toEqual(["08:00", "08:45", "11:00"]);
    expect(free(["09:29", "10:00"])).toEqual(["08:00", "10:15", "11:00"]);
    expect(free(["06:00", "07:45"], ["11:45", "12:00"])).toEqual(["08:00", "08:45", "09:30", "10:15", "11:00"]);
    expect(free(["00:00", "23:59"])).toEqual([]);
  });
});

describe("the most sessions in a day and in a week", () => {
  // 4 January 2027 is a Monday, so the 10th is a Sunday.
  const days = (more: Partial<Hours>, counted: string[], zone = "UTC") =>
    starts(freeSlots({ ...hours({ timeZone: zone, sessionMinutes: 60, pauseMinutes: 0, week: every("20:00-22:00") }), ...more }, { now: at("2027-01-01T00:00Z"), from: at("2027-01-04T00:00Z"), to: at("2027-01-13T00:00Z"), counted: counted.map(at) }));
  const on = (found: string[]) => [...new Set(found.map((start) => start.slice(8, 10)))].map(Number);

  test("a day with that many has no free times, and one with fewer has all of them", () => {
    const booked = ["2027-01-05T20:00Z", "2027-01-05T21:00Z", "2027-01-06T20:00Z"];
    expect(on(days({ perDay: 2 }, booked))).toEqual([4, 6, 7, 8, 9, 10, 11, 12]);
    expect(on(days({ perDay: 1 }, booked))).toEqual([4, 7, 8, 9, 10, 11, 12]);
    expect(days({ perDay: 1 }, [])).toHaveLength(18);
    expect(days({}, booked)).toHaveLength(18);
  });

  test("a week with that many has none from Monday to Sunday, and the next one isn't touched", () => {
    expect(on(days({ perWeek: 2 }, ["2027-01-04T20:00Z", "2027-01-10T21:00Z"]))).toEqual([11, 12]);
    // The Sunday before and the Monday after belong to other weeks.
    expect(on(days({ perWeek: 1 }, ["2027-01-03T23:59Z", "2027-01-11T00:00Z"]))).toEqual([4, 5, 6, 7, 8, 9, 10]);
    expect(on(days({ perWeek: 2, perDay: 1 }, ["2027-01-05T20:00Z"]))).toEqual([4, 6, 7, 8, 9, 10, 11, 12]);
  });

  test("days and weeks are the mentor's: Sunday night in Jakarta is still Sunday, and early Monday there is Sunday in UTC", () => {
    const jakarta = (counted: string) => on(days({ perWeek: 1 }, [counted], "Asia/Jakarta"));
    // Sunday the 10th, 23:30 in Jakarta, and half an hour later, when it is Monday there and still Sunday in UTC.
    expect(jakarta("2027-01-10T16:30Z")).toEqual([11, 12]);
    expect(jakarta("2027-01-10T17:00Z")).toEqual([4, 5, 6, 7, 8, 9, 10]);
    // And the other way round, west of UTC: Monday 02:00 in UTC is Sunday in New York. Their 20:00 is 01:00 UTC a day later.
    expect(days({ perWeek: 1 }, ["2027-01-11T02:00Z"], "America/New_York").at(0)).toBe("2027-01-04T01:00");
    expect(on(days({ perWeek: 1 }, ["2027-01-11T02:00Z"], "America/New_York"))).toEqual([4, 12]);
    expect(on(days({ perDay: 1 }, ["2027-01-04T17:30Z"], "Asia/Jakarta"))).toEqual([4, 6, 7, 8, 9, 10, 11, 12]);
  });
});

test("what the clocks show, and when", () => {
  const of = (zone: string, date: string, minutes: number) => {
    const moment = momentOf(zone, date, minutes);
    return moment === undefined ? undefined : new Date(moment).toISOString().slice(0, 16);
  };
  expect(of("Asia/Jakarta", "2027-01-04", 0)).toBe("2027-01-03T17:00");
  expect(of("Asia/Jakarta", "2027-01-04", 1440)).toBe("2027-01-04T17:00");
  expect(of("Europe/London", "2027-03-28", 60)).toBeUndefined();
  expect(of("Europe/London", "2027-03-28", 59)).toBe("2027-03-28T00:59");
  expect(of("Europe/London", "2027-03-28", 120)).toBe("2027-03-28T01:00");
  expect(of("Europe/London", "2027-10-31", 60)).toBe("2027-10-31T00:00");
  // Lord Howe moves its clocks by half an hour.
  expect(of("Australia/Lord_Howe", "2027-10-03", 2 * 60 + 15)).toBeUndefined();
  expect(of("Australia/Lord_Howe", "2027-10-03", 2 * 60 + 30)).toBe("2027-10-02T15:30");
  expect(dateAt("Pacific/Kiritimati", Date.parse("2027-01-04T10:00Z"))).toBe("2027-01-05");
  expect(dateAt("Pacific/Midway", Date.parse("2027-01-04T10:59Z"))).toBe("2027-01-03");
});
