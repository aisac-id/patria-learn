/** A booked session in words, for the student and for the mentor, and why one wasn't changed. */
import type { SessionRow } from "@patria/platform-kit/parts/session-rows";
import { calendarPath, mentorPath } from "../../address";
import { isLate } from "../../booking-state";
import type { Changed } from "../../change";
import type { Booked } from "../../server/booking-states";
import { sessionTime } from "../mentors/[mentor]/times";

/** Which of its two people looks at it. */
export type Side = "student" | "mentor";

export const otherOf = ({ mentor, student }: Booked, side: Side) => (side === "student" ? mentor : student);

/** What a row says. Its buttons come from the page. */
export function rowOf(session: Booked, side: Side, zone: string, now: Date): SessionRow {
  const { id, status, mentor, student, startsAt, endsAt, kind, purpose, link, note, reason, cancelledBy, course, shown } = session;
  const late = isLate(session, now);
  const willBe = status === "confirmed" && endsAt > now;
  const me = side === "student" ? student : mentor;
  return {
    id,
    state: late ? "not-answered" : status,
    // A student has no page.
    person: { name: otherOf(session, side).name, href: side === "student" && shown ? mentorPath(mentor.id) : undefined },
    ...sessionTime(+startsAt, +endsAt, zone),
    kind: kind ?? undefined,
    purpose,
    notes: [
      ...(course ? [{ label: "About the course", text: course }] : []),
      ...(note ? [{ label: side === "mentor" ? "Your note" : `Note from ${mentor.name}`, text: note }] : []),
      ...(reason ? [{ label: cancelledBy === me.id ? "Why you cancelled" : `Why ${otherOf(session, side).name} cancelled`, text: reason }] : []),
      // Not why: that is between the mentor and the admins.
      ...(side === "student" && status === "pending" && !late && !shown ? [{ label: "No answer yet", text: `${mentor.name} can't confirm sessions now. You can cancel this one and ask another mentor.` }] : []),
    ],
    callHref: (willBe && link) || undefined,
    calendarHref: willBe ? calendarPath(id) : undefined,
  };
}

type Why = Extract<Changed<object>, { ok: false }>["why"];
/** Why a session wasn't changed. */
export function changeNo(why: Why) {
  switch (why) {
    case "changed":
      return "This session changed meanwhile. The list shows how it is now.";
    case "gone":
      return "This session isn't there any more.";
    case "not-allowed":
      return "You can't confirm sessions now. You can still decline this one.";
    case "invalid":
      return "Not sent. Look at what you wrote: it may be empty or too long.";
    case "offline":
      return "The site didn't answer. Check your connection, then press the button again.";
    case "signed-out":
      return "Not sent. You're signed out. Sign in again in a new tab, then come back here.";
    case "blocked":
      return "Not sent. Something between you and the site refused it, maybe because of what the text says. Change it a little and try again.";
    default:
      return "Not sent. Something went wrong. Try again.";
  }
}

export const noLink = "This isn't a link. Copy it from the address bar of your call.";
export const noReason = "Say why, so the other person knows.";

/** The page of a list, with how many steps of each part are shown. Only what isn't the usual. */
export function stepsPath(path: string, { ahead = 1, past = 1 }: { ahead?: number; past?: number }) {
  const asked = new URLSearchParams();
  if (ahead > 1) asked.set("ahead", String(ahead));
  if (past > 1) asked.set("past", String(past));
  return asked.size ? `${path}?${asked}` : path;
}
