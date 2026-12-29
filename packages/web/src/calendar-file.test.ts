import { expect, test } from "vitest";
import { calendarFile, type CalendarSession } from "./calendar-file";

const session: CalendarSession = {
  id: 12,
  mentor: "Rina",
  student: "Wulan",
  startsAt: new Date("2027-01-14T12:00Z"),
  endsAt: new Date("2027-01-14T12:30Z"),
  purpose: "My grid",
  kind: null,
  link: "https://meet.example.org/rina",
  revision: 1,
  changedAt: new Date("2027-01-10T08:05:09.123Z"),
};
const file = (more: Partial<CalendarSession> = {}) => calendarFile({ ...session, ...more }, "learn.example.org");
/** The lines as a calendar reads them: a line that starts with a space goes on with the one before. */
const lines = (text: string) => text.replaceAll("\r\n ", "").split("\r\n");

test("what the mentor offers is the name of the entry, with its commas marked", () => {
  expect(lines(file({ kind: "CV, portfolio" }))).toContain("SUMMARY:CV\\, portfolio: Wulan and Rina");
});

test("a session as RFC 5545 has it", () => {
  expect(file()).toBe(
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Patria Learn//Sessions//EN",
      "BEGIN:VEVENT",
      "UID:session-12@learn.example.org",
      "SEQUENCE:1",
      "DTSTAMP:20270110T080509Z",
      "DTSTART:20270114T120000Z",
      "DTEND:20270114T123000Z",
      "SUMMARY:Session: Wulan and Rina",
      "DESCRIPTION:My grid\\n\\nhttps://meet.example.org/rina",
      "LOCATION:https://meet.example.org/rina",
      "URL:https://meet.example.org/rina",
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n"),
  );
});

test("without a link it says nothing about one", () => {
  expect(file({ link: "" })).toContain("DESCRIPTION:My grid\r\nSTATUS:CONFIRMED\r\n");
});

test("what someone wrote can't add a line of its own, or end a value", () => {
  const got = lines(file({ purpose: "a, b; c\\d\nEND:VEVENT\r\nX:1\rY\u0007", student: "Eve\r\nATTENDEE:mailto:x@example.com" }));
  expect(got).toContain("DESCRIPTION:a\\, b\\; c\\\\d\\nEND:VEVENT\\nX:1\\nY \\n\\nhttps://meet.example.org/rina");
  expect(got).toContain("SUMMARY:Session: Eve\\nATTENDEE:mailto:x@example.com and Rina");
  expect(got).toHaveLength(17);
});

test("no line is longer than 75 bytes, no letter is cut, and nothing is lost", () => {
  for (const letter of ["a", "é", "漢", "👩‍💻", "a漢👍"]) {
    const purpose = letter.repeat(200);
    const text = file({ purpose });
    for (const line of text.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(text).not.toContain("\ufffd");
    expect(lines(text).find((line) => line.startsWith("DESCRIPTION:"))).toBe(`DESCRIPTION:${purpose}\\n\\n${session.link}`);
  }
});
