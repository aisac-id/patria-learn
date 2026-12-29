import { Breadcrumb } from "@patria/platform-kit/parts/breadcrumb";
import { AssignmentHeader } from "@patria/platform-kit/parts/assignment-header";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { assignmentPath, catalogPath, coursePath, idFrom, mentorPath } from "@/address";
import { publishedAssignment } from "@/server/assignments";
import { pageTags } from "@/server/link-tags";
import { hasMentorPage } from "@/server/mentors";
import { placeSaid } from "../../../../assignments/words";
import { readerOrVisitor } from "../../../../reader";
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
  const [reader, aboutAuthor] = await Promise.all([readerOrVisitor("The page of an assignment"), course.authorId !== null && hasMentorPage(course.authorId)]);
  const own = reader !== undefined && reader.id === course.authorId;
  return (
    <Page name="assignment" width="medium" gap="md">
      <Breadcrumb parents items={[{ label: "Catalog", href: catalogPath() }, { label: course.title, href: coursePath(course) }]} />
      <AssignmentHeader
        title={assignment.title}
        course={{ name: course.title, href: coursePath(course) }}
        author={{ name: course.author, href: aboutAuthor ? mentorPath(course.authorId!) : undefined }}
        place={placeSaid(assignment.chapter)}
        instructions={assignment.instructions}
        action={own && <ButtonLink href={`/my-courses/${course.id}/assignments/${assignment.id}`}>Change this assignment</ButtonLink>}
      />
    </Page>
  );
}
