import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import type { Metadata } from "next";
import { idFrom } from "@/address";
import { groupSessionToChange, planning } from "@/server/group-sessions";
import { sendsMail } from "@/server/mail";
import { mentorOrRefused } from "@/server/member";
import { listTopics } from "@/server/topics";
import { found } from "../../../courses/shared";
import { none, toFields } from "../../../group-sessions/words";
import { SessionForm } from "../session-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Change a group session" };

export default async function ChangePage({ params }: { params: Promise<{ session: string }> }) {
  const { session: part } = await params;
  const member = await mentorOrRefused(`/my-mentorship/group-sessions/${part}`);
  const id = idFrom(part);
  const [page, session, topics] = await Promise.all([planning(member), id === undefined ? undefined : groupSessionToChange(member, id), listTopics()]);
  const { id: number, revision, ...stored } = found(page && session);
  const { timeZone, courses } = page!;
  const start = toFields(stored, timeZone);
  // A topic that an admin hid and a course that was unpublished can't be picked any more.
  if (!topics.some(({ id }) => String(id) === start.topic)) start.topic = none;
  if (!courses.some(({ id }) => String(id) === start.course)) start.course = none;
  return (
    <Page name="change-group-session" width="narrow" gap="lg">
      <PageHeader title="Change a group session" description={sendsMail() ? "Who has a seat keeps it. When you change the day, the time or the link, they get a mail about it, unless they want none." : "Who has a seat keeps it. This site sends no mail, so tell them yourself when you change the day or the time."} />
      <SessionForm memberId={member.id} session={{ id: number, revision }} start={start} timeZone={timeZone} courses={courses} topics={topics} />
    </Page>
  );
}
