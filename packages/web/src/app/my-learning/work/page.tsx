import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { catalogPath } from "@/address";
import { memberOrSignIn } from "@/server/member";
import { workBy, workPerStep } from "@/server/work";
import { More } from "../../more";
import { WorkList } from "../../work/work-list";
import { learningPages } from "../address";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My work" };

export default async function MyWorkPage({ searchParams }: { searchParams: Promise<{ more?: string | string[] }> }) {
  const member = await memberOrSignIn("/my-learning/work");
  const { work, total, steps } = await workBy(member, Number([(await searchParams).more].flat()[0]));
  return (
    <Page name="my-work" width="medium" gap="md">
      <QuickFilter label="My learning pages" choices={learningPages("work")} />
      <Answers>
        <PageHeader title="My work" description="What you built for assignments, and what their authors said about it. Only you and the author of the course see it." />
        <AnswerLine />
        {total > 0 ? (
          <WorkList label="My work" work={work} side="student" memberId={member.id} headingLevel={2} />
        ) : (
          <StateMessage kind="empty" headingLevel={2} title="You have not handed in anything yet" description="Some courses have something to build, under “Practice”. Hand in a link to it, and the author says what they think." action={<ButtonLink href={catalogPath()}>Browse the catalog</ButtonLink>} />
        )}
        <More shown={work.length} found={total} perStep={workPerStep} href={`/my-learning/work?more=${steps + 1}`} />
      </Answers>
    </Page>
  );
}
