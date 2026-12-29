import { expect, test } from "vitest";
import { limits } from "../../../limits";
import { daysOf, momentSaid, sessionTime } from "./times";
import { bookingNo, missing, noPurpose, noTime, noType, paused, waitingFor, type Why } from "./words";

const starts = ["2027-01-14T12:00Z", "2027-01-14T16:45Z", "2027-01-14T17:30Z"].map(Date.parse);

test("the same free times stand under the days and hours of whoever looks", () => {
  const at = (zone: string) => daysOf(starts, 30, zone).map(({ date, slots }) => [date, ...slots.map(({ from, to }) => `${from}-${to}`)]);
  expect(at("Asia/Jakarta")).toEqual([
    ["2027-01-14", "19:00-19:30", "23:45-00:15"],
    ["2027-01-15", "00:30-01:00"],
  ]);
  expect(at("America/New_York")).toEqual([["2027-01-14", "07:00-07:30", "11:45-12:15", "12:30-13:00"]]);
  expect(at("Asia/Kathmandu")[0]).toEqual(["2027-01-14", "17:45-18:15", "22:30-23:00", "23:15-23:45"]);
  expect(daysOf([], 30, "UTC")).toEqual([]);
});

test("each time is told apart by its moment, also when the clocks show the same hour twice", () => {
  // In Berlin the clocks go back on 31 October 2027, so 02:30 comes twice.
  const [day] = daysOf(["2027-10-31T00:30Z", "2027-10-31T01:30Z"].map(Date.parse), 30, "Europe/Berlin");
  expect(day!.slots.map(({ from }) => from)).toEqual(["02:30", "02:30"]);
  expect(new Set(day!.slots.map(({ value }) => value)).size).toBe(2);
});

test("a session in words", () => {
  expect(sessionTime(starts[1]!, starts[1]! + 1_800_000, "Asia/Jakarta")).toEqual({ day: "Thursday, 14 January 2027", time: "23:45 to 00:15" });
});

test("until when someone can't ask, in their own time and without a reproach", () => {
  expect(momentSaid(starts[1]!, "Asia/Jakarta")).toBe("Thursday, 14 January 2027, at 23:45");
  expect(paused("Thursday, 14 January 2027, at 23:45")).toMatch(/^You can ask for a session again from Thursday, 14 January 2027, at 23:45\. 2 or more of your sessions in the last 30 days were marked as missed\./);
});

test("what is still missing", () => {
  expect(missing({ picks: false, type: undefined, slot: null, purpose: " \n\u200b" })).toEqual({ slot: noTime, purpose: noPurpose });
  expect(missing({ picks: true, type: undefined, slot: "1", purpose: "My grid" })).toEqual({ type: noType });
  expect(missing({ picks: true, type: {}, slot: "1", purpose: "My grid" })).toEqual({});
});

test("each no says what happened and what to do", () => {
  const all: Why[] = ["slot-taken", "type-gone", "own-session", "too-many", "paused", "closed", "gone", "self-booking", "invalid", "offline", "signed-out", "other-site", "blocked", "failed"];
  const said = all.map((why) => bookingNo(why, "Rina"));
  expect(new Set(said).size).toBe(all.length);
  // Without an answer nobody knows whether it was sent.
  expect(said.filter((text) => !text.startsWith("Not sent."))).toEqual([bookingNo("offline", "Rina")]);
  expect(bookingNo("too-many", "Rina")).toContain(`${limits.bookingsAhead} sessions`);
});

test("what the sessions with this mentor wait for, and a new time first", () => {
  const [asked, moved, confirmed] = [{ confirmed: false, asksYou: false }, { confirmed: false, asksYou: true }, { confirmed: true, asksYou: false }];
  expect([waitingFor("Rina", []), waitingFor("Rina", [confirmed])]).toEqual([undefined, undefined]);
  expect(waitingFor("Rina", [confirmed, asked])).toMatch(/^Rina confirms or declines/);
  expect(waitingFor("Rina", [asked, moved])).toMatch(/^Rina moved a session/);
});
