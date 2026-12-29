/** A question under a lesson in words, and why something wasn't done with it. */
import type { QuestionRow } from "@patria/platform-kit/parts/question-rows";
import { lessonPath } from "../../address";
import { ago } from "../../ago";
import type { Changed } from "../../change";
import type { Question } from "../../server/questions";

type Reader = { id: string; isAdmin: boolean };

/** What someone may do with a question. The server decides again. `answers`: whether the author can answer now. */
export function rightsOn({ asker, course, answeredAt, hiddenAt, hiddenByAdmin }: Question, reader: Reader | undefined, answers: boolean) {
  const own = reader !== undefined && course.authorId === reader.id;
  return {
    takeBack: asker.id === reader?.id && !answeredAt,
    answer: own && answers && !hiddenAt,
    hide: !hiddenAt && (own || reader?.isAdmin === true),
    show: hiddenAt !== null && (reader?.isAdmin === true || (own && !hiddenByAdmin)),
  };
}

/** What a row says. Its buttons come from the page. */
export const rowOf = ({ id, asker, text, at, answer, answeredAt, hiddenAt, lesson, course }: Question, now: Date, withLesson = false): QuestionRow => ({
  id,
  name: asker.name,
  when: ago(at, now),
  text,
  about: withLesson ? { title: `${lesson.title}, in ${course.title}`, href: `${lessonPath(course, lesson)}#questions` } : undefined,
  answer: answer !== null && answeredAt ? { name: course.author, when: ago(answeredAt, now), text: answer } : undefined,
  state: hiddenAt ? "hidden" : answeredAt ? undefined : "waiting",
});

type Why = Extract<Changed<object>, { ok: false }>["why"];
export function questionNo(why: Why) {
  switch (why) {
    case "too-many":
      return "Not sent. You asked a lot lately. Wait for an answer first, or ask again tomorrow.";
    case "closed":
      return "Not sent. The author doesn't answer questions now.";
    case "changed":
      return "It was answered meanwhile, so it stays. The answer shows here now.";
    case "gone":
      return "That isn't there any more. Reload the page.";
    case "not-allowed":
      return "You can't do this with this question any more. Reload the page.";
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
