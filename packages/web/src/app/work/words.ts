/** Handed-in work in words, and why something wasn't done with it. */
import type { WorkRow } from "@patria/platform-kit/parts/work-rows";
import { assignmentPath } from "../../address";
import { ago } from "../../ago";
import type { Changed } from "../../change";
import type { Work } from "../../server/work";
import { cleanText } from "../../text";
import { shownAddress, webAddress } from "../../web-address";

/** Who looks: its student in the list of all theirs or on the page of the assignment, or its mentor. */
export type Side = "student" | "page" | "mentor";

const states = { submitted: "waiting", reviewed: "reviewed", needs_revision: "needs-changes" } as const;

/** What a row says. Its buttons come from the page. */
export function rowOf({ id, student, link, notes, state, handedInAt, feedback, reviewedAt, assignment, course }: Work, now: Date, side: Side): WorkRow {
  const about = { title: `${assignment.title}, in ${course.title}`, href: course.published ? assignmentPath(course, assignment) : undefined };
  const mentor = side === "mentor";
  return {
    id,
    title: mentor ? student.name : side === "student" ? assignment.title : "What you handed in",
    about: mentor ? about : side === "student" ? { ...about, title: course.title } : undefined,
    state: states[state],
    when: `Handed in ${ago(handedInAt, now)}`,
    link: { href: link, label: shownAddress(link) },
    notes: notes ? { label: mentor ? `What ${student.name} says` : "What you said", text: notes } : undefined,
    feedback:
      feedback !== null && reviewedAt
        ? { label: `${mentor ? "You" : course.author}${state === "submitted" ? ", about what was there before" : ""}`, when: ago(reviewedAt, now), text: feedback }
        : undefined,
  };
}

/** The first line of a request for a session about it. */
export const aboutWork = ({ title, link }: { title: string; link: string }) => `Look at my work for “${title}”: ${link}`;
/** What someone asks for when they come from their work: that line, and under it what they typed before. */
export function purposeWith(work: { title: string; link: string }, typed: string, most: number) {
  const line = aboutWork(work);
  const all = typed.includes(work.link) ? typed : [line, typed].filter((part) => part.trim()).join("\n\n");
  return all.length <= most ? all : typed;
}

export const linkProblem = (link: string) => (!link.trim() ? "Paste a link to your work." : !webAddress(link) ? "This isn't a link. Copy it from the address bar of the page with your work." : undefined);
export const feedbackProblems = ({ state, feedback }: { state: string; feedback: string }) => ({ ...(!state && { state: "Say which of the two it is." }), ...(!cleanText(feedback) && { feedback: "Write what is good, and what to do next." }) }) as { state?: string; feedback?: string };

type Why = Extract<Changed<object>, { ok: false }>["why"];
/** Why nothing was sent. `other` is who is at the other side: the author for a student, and the student for a mentor. */
export function workNo(why: Why, side: Side, other: string) {
  switch (why) {
    case "changed":
      return side === "mentor" ? `Not sent. ${other} handed in something else meanwhile. Close this and look at it first.` : `Not sent. ${other} answered meanwhile, or you changed it somewhere else. Close this and look at it first.`;
    case "closed":
      return `Not sent. ${other} doesn't look at work now.`;
    case "gone":
      return side === "mentor" ? `Not sent. ${other} took it back meanwhile.` : "Not sent. This assignment isn't there any more.";
    case "not-allowed":
      return "Not sent. You can't do this any more. Reload the page.";
    case "invalid":
      return "Not sent. Look at what you wrote again.";
    case "offline":
      return "Not sent. The site didn't answer. Check your connection, then press the button again.";
    case "signed-out":
      return "Not sent. You're signed out. Sign in again in a new tab, then come back here.";
    case "blocked":
      return "Not sent. Something between you and the site refused it, maybe because of what the text says. Change it a little and try again.";
    default:
      return "Not sent. Something went wrong. Try again.";
  }
}
