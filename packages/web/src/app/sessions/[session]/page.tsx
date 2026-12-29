import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { Breadcrumb } from "@patria/platform-kit/parts/breadcrumb";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { Text } from "@patria/platform-kit/parts/text";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { groupSessionPath, groupSessionsPath, idFrom } from "@/address";
import { groupSession } from "@/server/group-sessions";
import { pageTags } from "@/server/link-tags";
import { listTopics } from "@/server/topics";
import { found } from "../../courses/shared";
import { Seat } from "../../group-sessions/seat";
import { isAhead, isFull } from "../../group-sessions/words";
import { readerOrVisitor } from "../../reader";
import { Header } from "./header";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ session: string }> };

/** The session at this address, for whoever looks. Old or missing words are sent on to the current ones. */
async function sessionAt({ params }: Props) {
  const { session: part } = await params;
  const id = idFrom(part);
  const member = await readerOrVisitor("The page of a group session");
  const now = new Date();
  const session = found(id === undefined ? undefined : await groupSession(id, member, now));
  if (`/sessions/${part}` !== groupSessionPath(session)) redirect(groupSessionPath(session));
  return { session, member, now };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { session } = await sessionAt(props);
  const tags = await pageTags({ path: groupSessionPath(session), title: session.title, description: `A group session with ${session.mentor.name}. ${session.description}` });
  // Only who has a seat still sees it.
  return session.shown ? tags : { ...tags, robots: { index: false, follow: false } };
}

export default async function GroupSessionPage(props: Props) {
  const { session, member, now } = await sessionAt(props);
  const { own, seat } = session;
  const listed = await listTopics();
  const ahead = isAhead(session, now);
  return (
    <Page name="group-session" width="medium" gap="md">
      <Breadcrumb parents items={[{ label: "Group sessions", href: groupSessionsPath() }]} />
      <Answers>
        <AnswerLine />
        <Header
          session={session}
          now={now}
          topicListed={listed.some(({ id }) => id === session.topic?.id)}
          action={
            own ? (
              <ButtonLink href="/my-mentorship/group-sessions">My group sessions</ButtonLink>
            ) : ahead ? (
              <Seat session={{ id: session.id, title: session.title }} is={seat ? "seated" : !member ? "visitor" : isFull(session) ? "full" : "free"} />
            ) : (
              <>
                <Text>{session.status === "cancelled" ? (session.cancelReason ? `${session.mentor.name} called this session off: ${session.cancelReason}` : `${session.mentor.name} called this session off.`) : "This session is over."}</Text>
                <ButtonLink href={groupSessionsPath()}>See what is ahead</ButtonLink>
              </>
            )
          }
        />
      </Answers>
    </Page>
  );
}
