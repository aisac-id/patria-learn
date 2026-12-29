import { Breadcrumb } from "@patria/platform-kit/parts/breadcrumb";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import type { Metadata } from "next";
import { theEnd } from "../../../../assignments/words";
import { authorOf } from "../../load";
import { AssignmentForm } from "../assignment-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Add an assignment" };

export default async function NewAssignmentPage({ params }: { params: Promise<{ course: string }> }) {
  const { course: part } = await params;
  const { member, course } = await authorOf(part, `/my-courses/${encodeURIComponent(part)}/assignments/new`);
  return (
    <Page name="new-assignment" width="narrow" gap="lg">
      <PageHeader
        above={<Breadcrumb items={[{ label: "My courses", href: "/my-courses" }, { label: course.details.title || "Course without a title", href: `/my-courses/${course.id}` }, { label: "Add an assignment" }]} />}
        title="Add an assignment"
        description={course.status === "published" ? "Everyone who reads the course sees it at once." : "Readers see it once the course is published."}
      />
      <AssignmentForm memberId={member.id} course={{ id: course.id, chapters: course.outline }} start={{ title: "", instructions: "", chapter: theEnd }} />
    </Page>
  );
}
