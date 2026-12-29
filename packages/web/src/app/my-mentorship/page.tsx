import { Alert } from "@patria/platform-kit/parts/alert";
import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { Section } from "@patria/platform-kit/parts/section";
import { SetupChecklist } from "@patria/platform-kit/parts/setup-checklist";
import { Stack } from "@patria/platform-kit/parts/stack";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import { Text } from "@patria/platform-kit/parts/text";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { mentorPath } from "@/address";
import { answering, mentorSessions, sessionsPerStep, wasAsked } from "@/server/booking-states";
import { plannedAny } from "@/server/group-sessions";
import { memberOrSignIn } from "@/server/member";
import { isSetUp, mentorSetup } from "@/server/mentor-setup";
import { isMentor } from "@/server/permissions";
import { waitingFor } from "@/server/waiting";
import { More } from "../more";
import { BookedSessions } from "../my-sessions/booked-sessions";
import { stepsPath } from "../my-sessions/words";
import { HideSetup } from "./hide-setup";
import { mentorPages } from "./pages";
import { setupSteps } from "./setup";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My mentorship" };

type Asked = string | string[] | undefined;
const number = (value: Asked) => Number([value].flat()[0]);

/** Also for someone who isn't a mentor any more and still has sessions. */
export default async function MyMentorshipPage({ searchParams }: { searchParams: Promise<{ ahead?: Asked; past?: Asked }> }) {
  const member = await memberOrSignIn("/my-mentorship");
  const mentors = isMentor(member);
  const planned = !mentors && (await plannedAny(member));
  if (!mentors && !planned && !(await wasAsked(member))) forbidden();
  const asked = await searchParams;
  const now = new Date();
  const [page, setup, waiting, { ahead, past }] = await Promise.all([answering(member), mentors ? mentorSetup(member) : undefined, waitingFor(member, now), mentorSessions(member, { ahead: number(asked.ahead), past: number(asked.past) }, now)]);
  const list = { side: "mentor", zone: page?.timeZone ?? "UTC", link: page?.link, confirms: page?.confirms ?? false, now } as const;
  // Nothing they do makes a suspended page bookable.
  const steps = setup && !setup.hidden && !isSetUp(setup) && !page?.suspended ? setupSteps(setup) : undefined;
  const pending = ahead.sessions.filter(({ status }) => status === "pending");
  const [requests, moved] = [pending.filter(({ pickedBy }) => pickedBy === "student"), pending.filter(({ pickedBy }) => pickedBy === "mentor")];
  const confirmed = ahead.sessions.filter(({ status }) => status !== "pending");
  return (
    <Page name="my-mentorship" width="medium" gap="md">
      {mentors && <QuickFilter label="Mentor pages" choices={mentorPages("sessions", waiting)} />}
      <Answers>
        <PageHeader title="My mentorship" description="The sessions students asked you for. Only you and that student see them." meta={
            mentors ? (
              page && !page.suspended && <TextLink alone href={mentorPath(member.id)}>See your page as everyone sees it</TextLink>
            ) : (
              planned && <TextLink alone href="/my-mentorship/group-sessions">My group sessions</TextLink>
            )
          }
        />
        {!mentors && <Alert title="You aren't a mentor any more, so you can't confirm sessions. You can still decline, cancel and complete the ones you have." />}
        {mentors && page?.suspended && <Alert tone="danger" title="An admin suspended your page, so you can't confirm sessions. You can still decline, cancel and complete the ones you have." />}
        <AnswerLine />
        {steps && <SetupChecklist title="Before students can book you" description="If you only want to write courses, hide this list." steps={steps} dismiss={<HideSetup />} />}
        {ahead.total + past.total === 0 ? (
          !steps && <NoneYet page={page} />
        ) : (
          <Stack gap="xl">
            <Section title="Waiting for your answer" description={requests.length ? "The time is held until you answer, or until it starts." : undefined}>
              {requests.length ? <BookedSessions label="Requests" sessions={requests} {...list} /> : <Text tone="muted">Nobody is waiting.</Text>}
            </Section>
            {moved.length > 0 && (
              <Section title="Waiting for the student" description="You moved these. They say whether the new time suits them.">
                <BookedSessions label="Sessions you moved" sessions={moved} {...list} />
              </Section>
            )}
            {confirmed.length > 0 && (
              <Section title="Confirmed">
                <BookedSessions label="Confirmed sessions" sessions={confirmed} {...list} />
              </Section>
            )}
            <More shown={ahead.sessions.length} found={ahead.total} perStep={sessionsPerStep} href={stepsPath("/my-mentorship", { ahead: ahead.steps + 1, past: past.steps })} />
            {past.total > 0 && (
              <Section title="Past and called off">
                <BookedSessions label="Sessions that are past or called off" sessions={past.sessions} {...list} />
                <More shown={past.sessions.length} found={past.total} perStep={sessionsPerStep} href={stepsPath("/my-mentorship", { ahead: ahead.steps, past: past.steps + 1 })} />
              </Section>
            )}
          </Stack>
        )}
      </Answers>
    </Page>
  );
}

/** What to do so that students can ask. */
function NoneYet({ page }: { page: Awaited<ReturnType<typeof answering>> }) {
  if (!page)
    return (
      <StateMessage
        kind="empty"
        headingLevel={2}
        title="First make your mentor page"
        description="Students read it before they ask for a session. After that you say when you have time."
        action={
          <ButtonLink href="/my-mentorship/profile" variant="primary">
            Make my mentor page
          </ButtonLink>
        }
      />
    );
  return (
    <StateMessage
      kind="empty"
      headingLevel={2}
      title="Nobody has asked for a session yet"
      description={page.open ? "When a student picks one of your free times, it shows here." : "Your page says that you don't take new sessions now. You can change that on it."}
      action={page.open ? <ButtonLink href="/my-mentorship/availability">Change my hours</ButtonLink> : <ButtonLink href="/my-mentorship/profile">Change my page</ButtonLink>}
    />
  );
}
