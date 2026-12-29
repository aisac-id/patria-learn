import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { planning } from "@/server/group-sessions";
import { mentorOrRefused } from "@/server/member";
import { listTopics } from "@/server/topics";
import { emptyFields } from "../../../group-sessions/words";
import { SessionForm } from "../session-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Plan a group session" };

export default async function PlanPage() {
  const member = await mentorOrRefused("/my-mentorship/group-sessions/new");
  const [page, topics] = await Promise.all([planning(member), listTopics()]);
  // That page says what to do first.
  if (!page) redirect("/my-mentorship/group-sessions");
  return (
    <Page name="plan-group-session" width="narrow" gap="lg">
      <PageHeader title="Plan a group session" description="Everyone sees it at once under “Group sessions” and on your page." />
      <SessionForm memberId={member.id} start={emptyFields(page.link)} timeZone={page.timeZone} courses={page.courses} topics={topics} />
    </Page>
  );
}
