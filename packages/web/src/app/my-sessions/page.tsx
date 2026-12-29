import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { Section } from "@patria/platform-kit/parts/section";
import { Stack } from "@patria/platform-kit/parts/stack";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import { Text } from "@patria/platform-kit/parts/text";
import type { Metadata } from "next";
import { groupSessionsPath, mentorsPath } from "@/address";
import { sessionsPerStep, studentSessions } from "@/server/booking-states";
import { seatsOf } from "@/server/group-sessions";
import { memberOrSignIn } from "@/server/member";
import { Rows } from "../group-sessions/rows";
import { More } from "../more";
import { BookedSessions } from "./booked-sessions";
import { stepsPath, waitingFor } from "./words";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My sessions", robots: { index: false, follow: false } };

type Asked = string | string[] | undefined;
const number = (value: Asked) => Number([value].flat()[0]);

export default async function MySessionsPage({ searchParams }: { searchParams: Promise<{ ahead?: Asked; past?: Asked }> }) {
  const member = await memberOrSignIn("/my-sessions");
  const asked = await searchParams;
  const now = new Date();
  const [{ ahead, past }, seats] = await Promise.all([studentSessions(member, { ahead: number(asked.ahead), past: number(asked.past) }, now), seatsOf(member, now)]);
  const some = ahead.total + past.total > 0;
  const find = (
    <ButtonLink href={mentorsPath({ open: true })} variant="primary">
      Find a mentor
    </ButtonLink>
  );
  const list = { side: "student", zone: "UTC", now } as const;
  return (
    <Page name="my-sessions" width="medium" gap="md">
      <Answers>
        <PageHeader title="My sessions" description="The sessions you asked a mentor for. Only you and that mentor see them." action={(some || seats.length > 0) && find} />
        <AnswerLine />
        {!some && !seats.length ? (
          <StateMessage kind="empty" headingLevel={2} title="You have not asked for a session yet" description="Open the page of a mentor, pick a free time and say what you would like to talk about. Then you find it here. A group session needs no asking: take a seat in one." action={
              <>
                {find}
                <ButtonLink href={groupSessionsPath()}>Group sessions</ButtonLink>
              </>
            }
          />
        ) : (
          <Stack gap="xl">
            {seats.length > 0 && (
              <Section title="Group sessions" description="You have a seat in these.">
                <Rows label="Group sessions" sessions={seats} zone="UTC" now={now} seated />
              </Section>
            )}
            {some && (
              <Section title="Ahead" description={waitingFor(ahead.sessions)}>
                {ahead.total ? <BookedSessions label="Sessions ahead" sessions={ahead.sessions} {...list} /> : <Text tone="muted">You have no session ahead.</Text>}
                <More shown={ahead.sessions.length} found={ahead.total} perStep={sessionsPerStep} href={stepsPath("/my-sessions", { ahead: ahead.steps + 1, past: past.steps })} />
              </Section>
            )}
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
