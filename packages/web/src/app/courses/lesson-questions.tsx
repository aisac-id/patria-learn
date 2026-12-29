import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { AskMentor } from "@patria/platform-kit/parts/ask-mentor";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Section } from "@patria/platform-kit/parts/section";
import { Stack } from "@patria/platform-kit/parts/stack";
import { askAboutPath, lessonPath, signInPath } from "@/address";
import type { publishedLesson } from "@/server/courses";
import { publicMentor } from "@/server/mentors";
import type { Member } from "@/server/permissions";
import { questionsPerStep, questionsUnder, takesQuestions } from "@/server/questions";
import { More } from "../more";
import { AskQuestion } from "../questions/member-parts";
import { Questions } from "../questions/questions";

type Props = Pick<NonNullable<Awaited<ReturnType<typeof publishedLesson>>>, "course" | "lesson"> & { reader?: Pick<Member, "id" | "isAdmin">; steps: number };

/** Under a lesson: what readers asked its author, and how to ask them. Reading works without the page's script. */
export async function LessonQuestions({ course, lesson, reader, steps }: Props) {
  const [{ questions, total, steps: shown }, takes, page] = await Promise.all([
    questionsUnder(reader, lesson.id, steps),
    takesQuestions(course.id),
    course.authorId ? publicMentor(course.authorId) : undefined,
  ]);
  const own = reader !== undefined && reader.id === course.authorId;
  const books = !own && page?.open ? askAboutPath(page.id, { course: course.id, lesson: lesson.id }) : undefined;
  const asks = !own && takes;
  if (!total && !asks && !books) return null;
  const path = lessonPath(course, lesson);
  return (
    <Answers>
      <Stack gap="lg">
        <AnswerLine />
        {total > 0 && (
          <Section id="questions" title="Questions about this lesson">
            <Questions label="Questions about this lesson" questions={questions} reader={reader} answers={takes} />
            <More shown={questions.length} found={total} perStep={questionsPerStep} href={`${path}?questions=${shown + 1}#questions`} />
          </Section>
        )}
        {(asks || books) && (
          <AskMentor
            name={course.author}
            href={books}
            ask={
              asks &&
              (reader ? (
                <AskQuestion memberId={reader.id} lesson={lesson.id} author={course.author} />
              ) : (
                <ButtonLink size="sm" href={signInPath(path)}>
                  Ask a question
                </ButtonLink>
              ))
            }
          />
        )}
      </Stack>
    </Answers>
  );
}
