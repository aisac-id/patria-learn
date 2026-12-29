import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { Breadcrumb } from "@patria/platform-kit/parts/breadcrumb";
import { AssignmentHeader } from "@patria/platform-kit/parts/assignment-header";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { Row } from "@patria/platform-kit/parts/row";
import { Section } from "@patria/platform-kit/parts/section";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { assignmentPath, catalogPath, coursePath, idFrom, mentorPath, signInPath } from "@/address";
import { publishedAssignment } from "@/server/assignments";
import { pageTags } from "@/server/link-tags";
import { hasMentorPage } from "@/server/mentors";
import { takesQuestions } from "@/server/questions";
import { workOn } from "@/server/work";
import { placeSaid } from "../../../../assignments/words";
import { readerOrVisitor } from "../../../../reader";
import { HandIn } from "../../../../work/member-parts";
import { WorkList } from "../../../../work/work-list";
import { found } from "../../../shared";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ course: string; assignment: string }> };

/** The assignment at this address. Old or missing words are sent on to the current ones. */
async function assignmentAt({ params }: Props) {
  const part = await params;
  const [course, id] = [idFrom(part.course), idFrom(part.assignment)];
  const assignment = found(course === undefined || id === undefined ? undefined : await publishedAssignment(course, id));
  const path = assignmentPath(assignment.course, assignment);
  if (`/courses/${part.course}/assignments/${part.assignment}` !== path) redirect(path);
  return assignment;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const assignment = await assignmentAt(props);
  const { course, title, instructions } = assignment;
  return pageTags({ path: assignmentPath(course, assignment), title: `${title} · ${course.title}`, description: `Something to build, in “${course.title}” by ${course.author}. ${instructions}` });
}

export default async function AssignmentPage(props: Props) {
  const assignment = await assignmentAt(props);
  const { course } = assignment;
  const [reader, aboutAuthor, takes] = await Promise.all([readerOrVisitor("The page of an assignment"), course.authorId !== null && hasMentorPage(course.authorId), takesQuestions(course.id)]);
  const own = reader !== undefined && reader.id === course.authorId;
  const work = reader && !own ? await workOn(reader, assignment.id) : undefined;
  return (
    <Page name="assignment" width="medium" gap="md">
      <Breadcrumb parents items={[{ label: "Catalog", href: catalogPath() }, { label: course.title, href: coursePath(course) }]} />
      <AssignmentHeader
        title={assignment.title}
        course={{ name: course.title, href: coursePath(course) }}
        author={{ name: course.author, href: aboutAuthor ? mentorPath(course.authorId!) : undefined }}
        place={placeSaid(assignment.chapter)}
        instructions={assignment.instructions}
        action={
          own && (
            <Row>
              <ButtonLink href={`/my-courses/${course.id}/assignments/${assignment.id}`}>Change this assignment</ButtonLink>
              <ButtonLink href="/my-mentorship/work">Work of students</ButtonLink>
            </Row>
          )
        }
      />
      {!own && (
        <Answers>
          <AnswerLine />
          {work ? (
            <Section title="Your work" description={`Only you and ${course.author} see it.`}>
              <WorkList label="Your work" work={[work]} side="page" memberId={reader!.id} />
            </Section>
          ) : (
            takes && (
              <Section title="Hand in your work" description={`Send a link to what you built, and ${course.author} says what they think of it. Only the two of you see it.`}>
                {reader ? (
                  <HandIn memberId={reader.id} assignment={assignment} author={course.author} />
                ) : (
                  <Row>
                    <ButtonLink href={signInPath(assignmentPath(course, assignment))}>Sign in to hand in your work</ButtonLink>
                  </Row>
                )}
              </Section>
            )
          )}
        </Answers>
      )}
    </Page>
  );
}
