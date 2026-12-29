import { ItemList } from "@patria/platform-kit/parts/item-list";
import { Section } from "@patria/platform-kit/parts/section";
import { assignmentPath } from "@/address";
import type { Assignment } from "@/server/assignments";
import { placeSaid } from "./words";

/** What to build with what was read, on the page of a course or after a lesson. Nothing when there is nothing. */
export function Practice({ course, assignments }: { course: { id: number; title: string }; assignments: Assignment[] }) {
  if (!assignments.length) return null;
  return (
    <Section title="Practice" description="Build something small with what you read.">
      <ItemList label="Practice" items={assignments.map((assignment) => ({ id: assignment.id, title: assignment.title, href: assignmentPath(course, assignment), meta: placeSaid(assignment.chapter) }))} />
    </Section>
  );
}
