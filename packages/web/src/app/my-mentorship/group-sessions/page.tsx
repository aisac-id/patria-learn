import { Alert } from "@patria/platform-kit/parts/alert";
import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { groupSessionsPerStep, myGroupSessions, planning, plannedAny } from "@/server/group-sessions";
import { memberOrSignIn } from "@/server/member";
import { isMentor } from "@/server/permissions";
import { waitingFor } from "@/server/waiting";
import { Rows } from "../../group-sessions/rows";
import { More } from "../../more";
import { mentorPages } from "../pages";
import { SessionButtons } from "./session-buttons";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My group sessions" };

/** Also for someone who isn't a mentor any more and planned some: people have a seat in them. */
export default async function MyGroupSessionsPage({ searchParams }: { searchParams: Promise<{ more?: string | string[] }> }) {
  const member = await memberOrSignIn("/my-mentorship/group-sessions");
  const mentors = isMentor(member);
  if (!mentors && !(await plannedAny(member))) forbidden();
  const now = new Date();
  const [page, waiting, { sessions, total, steps }] = await Promise.all([mentors ? planning(member) : undefined, waitingFor(member, now), myGroupSessions(member, Number([(await searchParams).more].flat()[0]), now)]);
  const plan = page && (
    <ButtonLink href="/my-mentorship/group-sessions/new" variant="primary">
      Plan a group session
    </ButtonLink>
  );
  return (
    <Page name="my-group-sessions" width="medium" gap="md">
      {mentors && <QuickFilter label="Mentor pages" choices={mentorPages("group", waiting)} />}
      <Answers>
        <PageHeader title="My group sessions" description="You explain something live, and everyone with a seat can ask. Only you see here who has one." action={total > 0 && plan} />
        {!page && total > 0 && <Alert title="Nobody finds these now, because your page as a mentor isn't shown. Who has a seat still sees theirs, and you can still call them off." />}
        <AnswerLine />
        {total > 0 ? (
          <Rows label="My group sessions" sessions={sessions} zone={sessions[0]!.timeZone} now={now} oneMentor seated headingLevel={2} actions={Object.fromEntries(sessions.map((session) => [session.id, <SessionButtons key={session.revision} session={session} now={now} changes={page !== undefined} />]))} />
        ) : page ? (
          <StateMessage kind="empty" headingLevel={2} title="You have not planned one yet" description="Pick a day and say how many people can come. Everyone sees it under “Group sessions” and on your page." action={plan} />
        ) : (
          <StateMessage
            kind="empty"
            headingLevel={2}
            title="First make your mentor page"
            description="Everyone who looks at a group session can read who you are."
            action={
              <ButtonLink href="/my-mentorship/profile" variant="primary">
                Make my mentor page
              </ButtonLink>
            }
          />
        )}
        <More shown={sessions.length} found={total} perStep={groupSessionsPerStep} href={`/my-mentorship/group-sessions?more=${steps + 1}`} />
      </Answers>
    </Page>
  );
}
