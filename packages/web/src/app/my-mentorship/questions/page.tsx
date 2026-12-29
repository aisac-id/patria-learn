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
import { questionsFor, questionsPerStep } from "@/server/questions";
import { waitingFor } from "@/server/waiting";
import { More } from "../../more";
import { Questions } from "../../questions/questions";
import { mentorPages } from "../pages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Questions from readers" };

export default async function QuestionsPage({ searchParams }: { searchParams: Promise<{ more?: string | string[] }> }) {
  const member = await mentorOrRefused("/my-mentorship/questions");
  const [{ questions, total, steps }, waiting, page] = await Promise.all([questionsFor(member, Number([(await searchParams).more].flat()[0])), waitingFor(member), answering(member)]);
  const suspended = page?.suspended === true;
  return (
    <Page name="my-questions" width="medium" gap="md">
      <QuickFilter label="Mentor pages" choices={mentorPages("questions", waiting)} />
      <Answers>
        <PageHeader title="Questions from readers" description="What readers ask under the lessons of your published courses. Your answer stands there for everyone who reads the lesson. Hide what doesn't belong there." />
        {suspended && <Alert tone="danger" title="An admin suspended your page, so you can't answer questions, and readers can't ask new ones." />}
        <AnswerLine />
        {total > 0 ? (
          <Questions label="Questions from readers" questions={questions} reader={member} answers={!suspended} withLesson headingLevel={2} />
        ) : (
          <StateMessage kind="empty" headingLevel={2} title="Nobody has asked anything yet" description="Readers find “Ask a question” under each lesson of a course you published." action={<ButtonLink href="/my-courses">My courses</ButtonLink>} />
        )}
        <More shown={questions.length} found={total} perStep={questionsPerStep} href={`/my-mentorship/questions?more=${steps + 1}`} />
      </Answers>
    </Page>
  );
}
