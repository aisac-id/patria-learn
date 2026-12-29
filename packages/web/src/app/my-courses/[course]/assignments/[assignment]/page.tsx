import { Breadcrumb } from "@patria/platform-kit/parts/breadcrumb";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import type { Metadata } from "next";
import { myAssignment } from "@/server/assignments";
import { theEnd } from "../../../../assignments/words";
import { found } from "../../../../courses/shared";
import { authorOf, numberFrom } from "../../load";
import { AssignmentForm } from "../assignment-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Change an assignment" };

export default async function ChangeAssignmentPage({ params }: { params: Promise<{ course: string; assignment: string }> }) {
  const part = await params;
  const { member, course } = await authorOf(part.course, `/my-courses/${encodeURIComponent(part.course)}/assignments/${encodeURIComponent(part.assignment)}`);
  const id = numberFrom(part.assignment);
  const { revision, title, instructions, chapterId } = found(id === undefined ? undefined : await myAssignment(member, course.id, id));
  return (
    <Page name="change-assignment" width="narrow" gap="lg">
      <PageHeader
        above={<Breadcrumb items={[{ label: "My courses", href: "/my-courses" }, { label: course.details.title || "Course without a title", href: `/my-courses/${course.id}` }, { label: "Change an assignment" }]} />}
        title="Change an assignment"
        description={course.status === "published" ? "Everyone who reads the course sees a change at once." : "Readers see it once the course is published."}
      />
      <AssignmentForm memberId={member.id} course={{ id: course.id, chapters: course.outline }} assignment={{ id: id!, revision }} start={{ title, instructions, chapter: chapterId === null ? theEnd : String(chapterId) }} />
    </Page>
  );
}
