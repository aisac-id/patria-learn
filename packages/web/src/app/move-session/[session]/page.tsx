import { Breadcrumb } from "@patria/platform-kit/parts/breadcrumb";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { idFrom, movePath } from "@/address";
import { sessionToMove } from "@/server/booking-moves";
import { memberOrSignIn } from "@/server/member";
import { MoveSession } from "./move-session";
import { cantMove, listOf, whatHappens } from "./words";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Move a session", robots: { index: false, follow: false } };

/** For both of its people. For everyone else the session doesn't exist. */
export default async function MoveSessionPage({ params }: { params: Promise<{ session: string }> }) {
  const id = idFrom((await params).session);
  if (id === undefined) notFound();
  const member = await memberOrSignIn(movePath(id));
  const found = await sessionToMove(member, id);
  if (!found) notFound();
  const { by, session, closed, starts } = found;
  const other = by === "mentor" ? session.student : session.mentor;
  const list = listOf(by);
  return (
    <Page name="move-session" width="narrow" gap="md">
      <PageHeader above={<Breadcrumb parents items={[{ label: list.name, href: list.href }]} />} title={`Move the session with ${other}`} description={starts && whatHappens({ other, confirmed: session.confirmed })} />
      {starts ? (
        <MoveSession by={by} session={session} other={other} starts={starts} zone={found.timeZone} link={found.link} />
      ) : (
        <StateMessage kind="empty" headingLevel={2} title="This session can't be moved now" description={cantMove({ closed, left: session.left, mentor: session.mentor, by })} action={<ButtonLink href={list.href}>{list.name}</ButtonLink>} />
      )}
    </Page>
  );
}
