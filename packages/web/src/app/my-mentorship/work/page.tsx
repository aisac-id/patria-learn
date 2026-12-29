import { Alert } from "@patria/platform-kit/parts/alert";
import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { answering } from "@/server/booking-states";
import { mentorOrRefused } from "@/server/member";
import { waitingFor } from "@/server/waiting";
import { workFor, workPerStep } from "@/server/work";
import { More } from "../../more";
import { WorkList } from "../../work/work-list";
import { mentorPages } from "../pages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Work of students" };

export default async function WorkPage({ searchParams }: { searchParams: Promise<{ more?: string | string[] }> }) {
  const member = await mentorOrRefused("/my-mentorship/work");
  const [{ work, total, steps }, waiting, page] = await Promise.all([workFor(member, Number([(await searchParams).more].flat()[0])), waitingFor(member), answering(member)]);
  return (
    <Page name="handed-in-work" width="medium" gap="md">
      <QuickFilter label="Mentor pages" choices={mentorPages("work", waiting)} />
      <Answers>
        <PageHeader title="Work of students" description="What students built for the assignments of your courses. Say what is good, and what to do next. Only you and that student see it." />
        {page?.suspended === true && <Alert tone="danger" title="An admin suspended your page, so you can't give feedback, and students can't hand in work." />}
        <AnswerLine />
        {total > 0 ? (
          <WorkList label="Work of students" work={work} side="mentor" memberId={member.id} headingLevel={2} />
        ) : (
          <StateMessage kind="empty" headingLevel={2} title="Nobody has handed in anything yet" description="Add something to build under “Practice” on the page of a course. Students then hand in a link to what they made." action={<ButtonLink href="/my-courses">My courses</ButtonLink>} />
        )}
        <More shown={work.length} found={total} perStep={workPerStep} href={`/my-mentorship/work?more=${steps + 1}`} />
      </Answers>
    </Page>
  );
}
