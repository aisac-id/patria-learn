/** A session for many in words, and what is typed about a new one. */
import type { GroupSessionRow } from "@patria/platform-kit/parts/group-session-rows";
import { groupSessionPath } from "../../address";
import type { Changed } from "../../change";
import { groupLengths, limits } from "../../limits";
import type { GroupSession } from "../../server/group-sessions";
import { cleanLine, cleanText } from "../../text";
import { clockAt, dateAt, momentOf } from "../../time-zone";
import { webAddress } from "../../web-address";
import { sessionTime } from "../mentors/[mentor]/times";
import { changeNo } from "../my-sessions/words";

type Seats = Pick<GroupSession, "capacity" | "going">;
export const isFull = ({ capacity, going }: Seats) => going >= capacity;
export const seatsSaid = ({ capacity, going }: Seats) => (going >= capacity ? (capacity === 1 ? "The one seat is taken" : `All ${capacity} seats are taken`) : `${capacity - going} of ${capacity} ${capacity === 1 ? "seat" : "seats"} left`);
/** Until it ends, unless it was called off. */
export const isAhead = ({ status, endsAt }: Pick<GroupSession, "status" | "endsAt">, now: Date) => status === "scheduled" && endsAt > now;

/** What a row says, for everyone. */
export function rowOf(session: GroupSession, zone: string, now: Date): GroupSessionRow {
  const { id, title, mentor, topic, startsAt, endsAt, status, cancelReason } = session;
  return {
    id,
    title,
    href: groupSessionPath(session),
    mentor: mentor.name,
    topic: topic?.name,
    ...sessionTime(+startsAt, +endsAt, zone),
    seats: isAhead(session, now) ? seatsSaid(session) : undefined,
    state: status === "scheduled" ? undefined : status,
    notes: cancelReason ? [{ label: "Why it was called off", text: cancelReason }] : [],
  };
}

type Why = Extract<Changed<object>, { ok: false }>["why"];
/** Why someone didn't get a seat, or still has theirs. */
export function seatNo(why: Why) {
  switch (why) {
    case "full":
      return "Someone else was faster: all seats are taken now.";
    case "closed":
      return "This session is over, or it was called off.";
    case "not-allowed":
      return "This is your own session, so you need no seat.";
    default:
      return changeNo(why);
  }
}
/** Why a session of one's own wasn't planned, changed or called off. `changing`: it was planned before. */
export function planNo(why: Why, changing = false) {
  switch (why) {
    case "slot-taken":
      return "Not saved. You have another session at that time. Pick a different one.";
    case "too-many":
      if (changing) return `Not saved. The time or the link of this session changed ${limits.groupMoves} times while people had a seat, and that is the most. You can call it off and plan a new one.`;
      return `Not saved. You have ${limits.groupSessionsAhead} group sessions ahead, and that is the most.`;
    case "full":
      return "Not saved. More people than that have a seat already.";
    case "changed":
      return "Not saved. This session started, or it changed meanwhile. Reload the page to see how it is now.";
    case "gone":
      return "Not saved. This session isn't there any more, or nobody can see your mentor page now.";
    case "not-allowed":
      return "Not saved. Only mentors plan group sessions.";
    case "invalid":
      return "Not saved. Look at the day, the time, the course and the topic again.";
    default:
      return changeNo(why);
  }
}

export const none = "none";
/** As they are typed. The day and the time are those of the mentor's clocks. */
export type Fields = { title: string; description: string; date: string; time: string; minutes: string; seats: string; link: string; topic: string; course: string };
export const emptyFields = (link: string): Fields => ({ title: "", description: "", date: "", time: "", minutes: "60", seats: "20", link, topic: none, course: none });

type Stored = { title: string; description: string; startsAt: Date; endsAt: Date; capacity: number; meetingUrl: string; topicId: number | null; courseId: number | null };
export const toFields = ({ title, description, startsAt, endsAt, capacity, meetingUrl, topicId, courseId }: Stored, zone: string): Fields => ({
  title,
  description,
  date: dateAt(zone, +startsAt),
  time: clockAt(zone, +startsAt),
  minutes: String((+endsAt - +startsAt) / 60_000),
  seats: String(capacity),
  link: meetingUrl,
  topic: topicId === null ? none : String(topicId),
  course: courseId === null ? none : String(courseId),
});

/** The moment it starts, or undefined when no clock there ever shows that. */
export function startOf({ date, time }: Pick<Fields, "date" | "time">, zone: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || Number.isNaN(Date.parse(date)) || !/^\d\d:\d\d/.test(time)) return undefined;
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  return momentOf(zone, date, hours * 60 + minutes);
}
export const lastDay = (zone: string, now: number) => dateAt(zone, now + limits.groupDaysAhead * 86_400_000);

/** What is wrong with each field, and what to do. */
export function problems(fields: Fields, zone: string, now: number): Partial<Record<keyof Fields, string>> {
  const start = startOf(fields, zone);
  const seats = Number(fields.seats);
  const wrong: Partial<Record<keyof Fields, string>> = {};
  if (!cleanLine(fields.title)) wrong.title = "Give it a title.";
  if (!cleanText(fields.description)) wrong.description = "Say what it is about, and what to bring.";
  if (!fields.date) wrong.date = "Pick a day.";
  if (!fields.time) wrong.time = "Pick a time.";
  if (fields.date && fields.time) {
    if (start === undefined) wrong.time = "The clocks skip this time on that day. Pick another one.";
    else if (start <= now) wrong[dateAt(zone, now) === fields.date ? "time" : "date"] = "This is over already.";
    else if (start > now + limits.groupDaysAhead * 86_400_000) wrong.date = `Pick a day in the next ${limits.groupDaysAhead} days.`;
  }
  if (!fields.seats.trim() || !Number.isInteger(seats) || seats < 1 || seats > limits.groupSeats) wrong.seats = `Between 1 and ${limits.groupSeats}.`;
  if (!webAddress(fields.link)) wrong.link = "This isn't a link. Copy it from the address bar of your call.";
  return wrong;
}

/** What the server takes. Only for fields without a problem. */
export function toInput(fields: Fields, zone: string) {
  const start = startOf(fields, zone)!;
  const picked = (value: string) => (value === none ? null : Number(value));
  return {
    title: fields.title,
    description: fields.description,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + Number(fields.minutes) * 60_000).toISOString(),
    capacity: Number(fields.seats),
    link: fields.link,
    topic: picked(fields.topic),
    course: picked(fields.course),
  };
}

export const lengthChoices = groupLengths.map((minutes) => ({ value: String(minutes), label: minutes < 60 ? `${minutes} minutes` : minutes % 60 ? `${Math.floor(minutes / 60)} hour${minutes < 120 ? "" : "s"} ${minutes % 60} minutes` : `${minutes / 60} hour${minutes === 60 ? "" : "s"}` }));
