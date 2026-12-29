"use client";

import { AnswerLine, Answers, useAnswer } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { ConfirmDialog } from "@patria/platform-kit/parts/confirm-dialog";
import { ItemList } from "@patria/platform-kit/parts/item-list";
import { Section } from "@patria/platform-kit/parts/section";
import { Text } from "@patria/platform-kit/parts/text";
import { useState } from "react";
import { assignmentApi } from "@/address";
import { limits } from "@/limits";
import { useChange } from "@/use-change";
import { assignmentNo, placeSaid } from "../../../assignments/words";

type One = { id: number; title: string; chapter: { title: string } | null; /** How many students handed in work for it. */ handedIn: number };

/** The assignments of a course, under its lessons on its author's page. They are saved by themselves, not with the course. */
export function AssignmentList({ course, assignments }: { course: number; assignments: One[] }) {
  const full = assignments.length >= limits.assignmentsPerCourse;
  return (
    <Answers>
      <Section
        id="practice"
        title="Practice"
        description="Small things to build with what your lessons say. A course needs none."
        action={!full && <ButtonLink href={`/my-courses/${course}/assignments/new`}>Add an assignment</ButtonLink>}
      >
        <AnswerLine />
        {assignments.length > 0 && (
          <ItemList
            label="Practice"
            items={assignments.map((assignment) => ({
              id: assignment.id,
              title: assignment.title,
              href: `/my-courses/${course}/assignments/${assignment.id}`,
              meta: [placeSaid(assignment.chapter), assignment.handedIn > 0 && `${assignment.handedIn} handed in`].filter(Boolean).join(", "),
              actions: <Delete assignment={assignment} />,
            }))}
          />
        )}
        {full && <Text tone="muted">{`This course has ${limits.assignmentsPerCourse} assignments, and that is the most.`}</Text>}
      </Section>
    </Answers>
  );
}

function Delete({ assignment: { id, title, handedIn } }: { assignment: One }) {
  const { send } = useChange();
  const { say } = useAnswer();
  const [problem, setProblem] = useState<string>();
  return (
    <ConfirmDialog
      trigger={{ label: "Delete", variant: "outline", size: "sm" }}
      title={`Delete “${title}”?`}
      description={`Readers don't see it any more${handedIn ? `, and what ${handedIn === 1 ? "a student" : `${handedIn} students`} handed in for it is deleted too, with your feedback` : ""}. This can't be undone.`}
      confirmLabel="Delete"
      busyLabel="Deleting"
      tone="danger"
      errorMessage={problem}
      onConfirm={async () => {
        const got = await send("DELETE", assignmentApi(id));
        // Gone already is what they wanted.
        if (got.ok || got.why === "gone") return say({ text: `“${title}” is deleted.` });
        setProblem(assignmentNo(got.why).replace("Not saved.", "Not deleted."));
        throw new Error(got.why);
      }}
    />
  );
}
