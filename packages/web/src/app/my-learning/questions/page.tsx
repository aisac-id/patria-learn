import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { catalogPath } from "@/address";
import { memberOrSignIn } from "@/server/member";
import { questionsBy, questionsPerStep } from "@/server/questions";
import { More } from "../../more";
import { Questions } from "../../questions/questions";
import { learningPages } from "../address";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My questions" };

export default async function MyQuestionsPage({ searchParams }: { searchParams: Promise<{ more?: string | string[] }> }) {
  const member = await memberOrSignIn("/my-learning/questions");
  const { questions, total, steps } = await questionsBy(member, Number([(await searchParams).more].flat()[0]));
  return (
    <Page name="asked-questions" width="medium" gap="md">
      <QuickFilter label="My learning pages" choices={learningPages("questions")} />
      <Answers>
        <PageHeader title="My questions" description="What you asked under lessons, and what their authors answered. Everyone can read a question once it is answered." />
        <AnswerLine />
        {total > 0 ? (
          // Here someone only looks at what they asked. What else they may do with it is under the lesson.
          <Questions label="My questions" questions={questions} reader={{ id: member.id, isAdmin: false }} answers={false} withLesson headingLevel={2} />
        ) : (
          <StateMessage kind="empty" headingLevel={2} title="You have not asked anything yet" description="Stuck on a lesson? Press “Ask a question” under it, and its author answers there." action={<ButtonLink href={catalogPath()}>Browse the catalog</ButtonLink>} />
        )}
        <More shown={questions.length} found={total} perStep={questionsPerStep} href={`/my-learning/questions?more=${steps + 1}`} />
      </Answers>
    </Page>
  );
}
