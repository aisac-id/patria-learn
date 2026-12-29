import { QuestionRows } from "@patria/platform-kit/parts/question-rows";
import type { Member } from "@/server/permissions";
import type { Question } from "@/server/questions";
import { AnswerQuestion, QuestionButton } from "./member-parts";
import { rightsOn, rowOf } from "./words";

type Props = {
  label: string;
  questions: Question[];
  /** Who looks. Nobody for a visitor. */
  reader?: Pick<Member, "id" | "isAdmin">;
  /** Whether the author can answer now. */
  answers: boolean;
  /** For a list of several lessons. */
  withLesson?: boolean;
  headingLevel?: 2 | 3;
};

/** Questions with what this reader may do with each. */
export function Questions({ label, questions, reader, answers, withLesson, headingLevel }: Props) {
  const now = new Date();
  return (
    <QuestionRows
      label={label}
      headingLevel={headingLevel}
      rows={questions.map((question) => {
        const { id, asker, text, answer } = question;
        const may = rightsOn(question, reader, answers);
        const some = Object.values(may).some(Boolean);
        return {
          ...rowOf(question, now, withLesson),
          actions: some && reader && (
            <>
              {may.answer && <AnswerQuestion memberId={reader.id} id={id} asker={asker.name} text={text} answer={answer ?? undefined} />}
              {may.takeBack && <QuestionButton id={id} asker={asker.name} act="take-back" />}
              {may.hide && <QuestionButton id={id} asker={asker.name} act="hide" />}
              {may.show && <QuestionButton id={id} asker={asker.name} act="show" />}
            </>
          ),
        };
      })}
    />
  );
}
