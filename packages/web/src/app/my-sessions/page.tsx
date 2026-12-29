import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { Section } from "@patria/platform-kit/parts/section";
import { Stack } from "@patria/platform-kit/parts/stack";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import { Text } from "@patria/platform-kit/parts/text";
import type { Metadata } from "next";
import { mentorsPath } from "@/address";
import { sessionsPerStep, studentSessions } from "@/server/booking-states";
import { memberOrSignIn } from "@/server/member";
import { More } from "../more";
import { BookedSessions } from "./booked-sessions";
import { stepsPath } from "./words";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My sessions", robots: { index: false, follow: false } };

type Asked = string | string[] | undefined;
const number = (value: Asked) => Number([value].flat()[0]);

export default async function MySessionsPage({ searchParams }: { searchParams: Promise<{ ahead?: Asked; past?: Asked }> }) {
  const member = await memberOrSignIn("/my-sessions");
  const asked = await searchParams;
  const now = new Date();
  const { ahead, past } = await studentSessions(member, { ahead: number(asked.ahead), past: number(asked.past) }, now);
  const find = (
    <ButtonLink href={mentorsPath({ open: true })} variant="primary">
      Find a mentor
    </ButtonLink>
  );
  const list = { side: "student", zone: "UTC", now } as const;
  return (
    <Page name="my-sessions" width="medium" gap="md">
      <Answers>
        <PageHeader title="My sessions" description="The sessions you asked a mentor for. Only you and that mentor see them." action={ahead.total + past.total > 0 && find} />
        <AnswerLine />
        {ahead.total + past.total === 0 ? (
          <StateMessage kind="empty" headingLevel={2} title="You have not asked for a session yet" description="Open the page of a mentor, pick a free time and say what you would like to talk about. Then you find it here." action={find} />
        ) : (
          <Stack gap="xl">
            <Section title="Ahead" description={ahead.sessions.some(({ status }) => status === "pending") ? "Your mentor confirms or declines what is pending. The answer shows here." : undefined}>
              {ahead.total ? <BookedSessions label="Sessions ahead" sessions={ahead.sessions} {...list} /> : <Text tone="muted">You have no session ahead.</Text>}
              <More shown={ahead.sessions.length} found={ahead.total} perStep={sessionsPerStep} href={stepsPath("/my-sessions", { ahead: ahead.steps + 1, past: past.steps })} />
            </Section>
            {past.total > 0 && (
              <Section title="Past and called off">
                <BookedSessions label="Sessions that are past or called off" sessions={past.sessions} {...list} />
                <More shown={past.sessions.length} found={past.total} perStep={sessionsPerStep} href={stepsPath("/my-sessions", { ahead: ahead.steps, past: past.steps + 1 })} />
              </Section>
            )}
          </Stack>
        )}
      </Answers>
    </Page>
  );
}
