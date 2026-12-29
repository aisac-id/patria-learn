/** An assignment in words, and what is typed about a new one. */
import type { Changed } from "../../change";
import { limits } from "../../limits";
import type { Assignment } from "../../server/assignments";
import { cleanLine, cleanText } from "../../text";

/** Where in the course it comes. */
export const placeSaid = (chapter: { title: string } | null) => (chapter ? `After the chapter “${chapter.title}”` : "At the end of the course");

/** What comes after this lesson: those of its chapter after the last lesson of that, and after the last lesson of all also what comes at the end. */
export function dueAfter<One extends Pick<Assignment, "chapter">>(assignments: One[], chapters: { id: number; lessons: { id: number }[] }[], lesson: number) {
  const at = chapters.findIndex(({ lessons }) => lessons.at(-1)?.id === lesson);
  if (at < 0) return [];
  return assignments.filter(({ chapter }) => (chapter ? chapter.id === chapters[at]!.id : at === chapters.length - 1));
}

export const theEnd = "end";
/** As they are typed. */
export type Fields = { title: string; instructions: string; chapter: string };
export const toInput = ({ title, instructions, chapter }: Fields) => ({ title, instructions, chapter: chapter === theEnd ? null : Number(chapter) });
/** What is wrong with each field, and what to do. */
export const problems = ({ title, instructions }: Fields): Partial<Record<keyof Fields, string>> => ({ ...(!cleanLine(title) && { title: "Give it a title." }), ...(!cleanText(instructions) && { instructions: "Say what to build." }) });

type Why = Extract<Changed<object>, { ok: false }>["why"];
/** Why one wasn't saved or deleted. */
export function assignmentNo(why: Why) {
  switch (why) {
    case "changed":
      return "Not saved. You changed it somewhere else meanwhile. Copy what you typed, then reload the page.";
    case "gone":
      return "Not saved. This course or this assignment isn't there any more.";
    case "too-many":
      return `Not saved. This course has ${limits.assignmentsPerCourse} assignments, and that is the most.`;
    case "invalid":
      return "Not saved. The chapter you picked isn't there any more. Reload the page.";
    case "not-allowed":
      return "Not saved. Only mentors write assignments.";
    case "signed-out":
      return "Not saved. You're signed out. Sign in again in a new tab, then come back here.";
    case "offline":
      return "Not saved. The site didn't answer. Check your connection, then press the button again.";
    case "blocked":
      return "Not saved. Something between you and the site refused it, maybe because of what the text says. Change it a little and try again.";
    default:
      return "Not saved. Something went wrong. Try again.";
  }
}
