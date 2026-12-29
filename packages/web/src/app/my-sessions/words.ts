/** A booked session in words, for the student and for the mentor, and why one wasn't changed. */
import type { SessionRow } from "@patria/platform-kit/parts/session-rows";
import { calendarPath, coursePath, lessonPath, mentorPath } from "../../address";
import { isLate, type Side } from "../../booking-state";
import type { Changed } from "../../change";
import type { Booked } from "../../server/booking-states";
import { sessionTime } from "../mentors/[mentor]/times";
import { links } from "../settings/words";

export const otherOf = ({ mentor, student }: Booked, side: Side) => (side === "student" ? mentor : student);

/** What a row says. Its buttons come from the page. */
export function rowOf(session: Booked, side: Side, zone: string, now: Date): SessionRow {
  const { id, status, mentor, student, startsAt, endsAt, kind, purpose, link, note, notes, review, reason, cancelledBy, movedBy, movedFrom, pickedBy, missedAt, course, lesson, shown, about } = session;
  const late = isLate(session, now);
  const willBe = status === "confirmed" && endsAt > now;
  const me = side === "student" ? student : mentor;
  return {
    id,
    state: late ? "not-answered" : status === "confirmed" && missedAt ? "missed" : status,
    // A student has no page.
    person: { name: otherOf(session, side).name, href: side === "student" && shown ? mentorPath(mentor.id) : undefined },
    about: about ? { role: about.roleNow, goals: about.goals, links: links.flatMap(({ name, label }) => (about[name] ? [{ label, href: about[name] }] : [])) } : undefined,
    ...sessionTime(+startsAt, +endsAt, zone),
    kind: kind ?? undefined,
    purpose,
    notes: [
      ...(movedFrom ? [moved(session, { by: movedBy === me.id ? "You" : otherOf(session, side).name, from: movedFrom, zone, asks: status === "pending" && !late && shown && pickedBy !== side })] : []),
      ...(course && lesson ? [{ label: "About the lesson", text: `${lesson.title}, in ${course.title}`, href: lessonPath(course, lesson) }] : []),
      ...(course && !lesson ? [{ label: "About the course", text: course.title, href: coursePath(course) }] : []),
      ...(note ? [{ label: side === "mentor" ? "Your note" : `Note from ${mentor.name}`, text: note }] : []),
      ...(notes ? [{ label: "Notes of the session", text: notes }] : []),
      ...(review ? [{ label: `${side === "student" ? "Your review" : `What ${student.name} wrote about it`}${review.hiddenAt ? ", hidden by an admin" : ""}`, text: [review.tags.join(" · "), review.comment].filter(Boolean).join("\n") }] : []),
      ...(reason ? [{ label: cancelledBy === me.id ? "Why you cancelled" : `Why ${otherOf(session, side).name} cancelled`, text: reason }] : []),
      ...(side === "student" && status === "confirmed" && missedAt ? [{ label: `${mentor.name} marked it as missed`, text: "If you were there, tell them. They can still change it." }] : []),
      // Not why: that is between the mentor and the admins.
      ...(side === "student" && status === "pending" && !late && !shown ? [{ label: "No answer yet", text: `${mentor.name} can't confirm sessions now. You can cancel this one and ask another mentor.` }] : []),
    ],
    callHref: (willBe && link) || undefined,
    calendarHref: willBe ? calendarPath(id) : undefined,
  };
}

/** That it has another time than before, and what comes next. */
function moved({ startsAt, endsAt }: Booked, { by, from, zone, asks }: { by: string; from: Date; zone: string; asks: boolean }) {
  const { day, time } = sessionTime(+from, +from + (+endsAt - +startsAt), zone);
  return { label: `${by} moved it`, text: `It was on ${day}, ${time}.${asks ? " Say whether the new time suits you." : ""}` };
}

/** What a student's sessions ahead wait for, if anything. */
export function waitingFor(sessions: Pick<Booked, "status" | "pickedBy">[]) {
  const pending = sessions.filter(({ status }) => status === "pending");
  if (pending.some(({ pickedBy }) => pickedBy === "mentor")) return "A mentor moved a session. Say whether the new time suits you.";
  return pending.length ? "Your mentor confirms or declines what is pending. The answer shows here." : undefined;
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

/** Why a review wasn't published. */
export const reviewNo = (why: Why) => (why === "changed" ? "Not published. You wrote about this session before." : why === "not-allowed" ? "Only the student writes about a session." : changeNo(why));
export const nothingSaid = "Pick what was good, or write something.";

export const notesNo = "This session changed meanwhile, so the notes weren't saved. What you typed is still here: open them again.";
export const noLink = "This isn't a link. Copy it from the address bar of your call.";
export const noReason = "Say why, so the other person knows.";

/** The page of a list, with how many steps of each part are shown. Only what isn't the usual. */
export function stepsPath(path: string, { ahead = 1, past = 1 }: { ahead?: number; past?: number }) {
  const asked = new URLSearchParams();
  if (ahead > 1) asked.set("ahead", String(ahead));
  if (past > 1) asked.set("past", String(past));
  return asked.size ? `${path}?${asked}` : path;
}
