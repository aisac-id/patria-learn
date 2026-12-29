import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ApplicationRows } from "@patria/platform-kit/parts/application-rows";
import { Badge } from "@patria/platform-kit/parts/badge";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { ItemList } from "@patria/platform-kit/parts/item-list";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { SearchBox } from "@patria/platform-kit/parts/search-box";
import { Section } from "@patria/platform-kit/parts/section";
import { Split } from "@patria/platform-kit/parts/split";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import { Text } from "@patria/platform-kit/parts/text";
import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { catalogPath, mentorPath } from "@/address";
import { ago } from "@/ago";
import { limits } from "@/limits";
import { adminMembers, pausedMembers, perAdminPage, waitingApplications } from "@/server/admin";
import { cleanSearch } from "@/server/courses";
import { memberOrSignIn } from "@/server/member";
import { shownAddress } from "@/web-address";
import { More } from "../../more";
import { adminPages, mentorsPath } from "../address";
import { AnswerButtons, PageButton, PauseButton, RoleButton } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Mentors, for admins", robots: { index: false, follow: false } };

type Asked = string | string[] | undefined;
type Props = { searchParams: Promise<{ q?: Asked; more?: Asked; waiting?: Asked }> };

const first = (value: Asked) => [value].flat()[0];

// No loading.tsx and no <Suspense> above this page: with one, a refusal would be answered with status 200.
export default async function MentorsPage({ searchParams }: Props) {
  const member = await memberOrSignIn("/admin/mentors");
  if (!member.isAdmin) forbidden();
  const asked = await searchParams;
  const now = new Date();
  const q = cleanSearch(first(asked.q) ?? "");
  const [waiting, people, paused] = await Promise.all([waitingApplications(member, Number(first(asked.waiting))), adminMembers(member, { search: q, steps: Number(first(asked.more)) }), pausedMembers(member, now)]);

  return (
    <Page name="admin-mentors" width="medium" gap="md">
      <Answers>
        <QuickFilter label="Admin pages" choices={adminPages("mentors", waiting.found)} />
        <PageHeader title="Mentors" description="A mentor publishes courses without anyone checking them first, so look at who somebody is." />
        <AnswerLine />
        <Split
          side={
            <Section title={q ? "Members" : "Who is a mentor"} description="Search for any member to make them a mentor, or to take the role away.">
              <SearchBox action="/admin/mentors" label="Search members by name" defaultValue={q || undefined} />
              {people.members.length > 0 ? (
                <ItemList
                  label="Members"
                  items={people.members.map(({ id, name, role, joinedAt, published, page }) => ({
                    id,
                    title: name,
                    // Their page has their courses too.
                    href: page === "shown" ? mentorPath(id) : published ? catalogPath({ author: id }) : undefined,
                    badges: (
                      <>
                        <Badge tone={role === "mentor" ? "secondary" : "muted"}>{role === "mentor" ? "Mentor" : "Student"}</Badge>
                        {page === "suspended" && <Badge tone="danger">Page suspended</Badge>}
                      </>
                    ),
                    meta: `Joined ${ago(joinedAt, now)} · ${published === 1 ? "1 published course" : `${published} published courses`}`,
                    actions: (
                      <>
                        {page && <PageButton id={id} name={name} page={page} />}
                        <RoleButton id={id} name={name} role={role} />
                      </>
                    ),
                  }))}
                />
              ) : q ? (
                <StateMessage kind="empty" headingLevel={3} title={`No member matches “${q}”`} description="Try a shorter or a different part of the name." action={<ButtonLink href={mentorsPath({ waiting: waiting.steps })}>Clear search</ButtonLink>} />
              ) : (
                <Text tone="muted">Nobody is a mentor yet.</Text>
              )}
              <More perStep={perAdminPage} shown={people.members.length} found={people.found} href={mentorsPath({ q, more: people.steps + 1, waiting: waiting.steps })} />
            </Section>
          }
        >
          <Section title="Waiting for an answer" description={waiting.found ? "Who asked first is on top." : undefined}>
            {waiting.applications.length > 0 ? (
              <ApplicationRows
                label="Applications"
                rows={waiting.applications.map(({ id, name, sentAt, portfolioUrl, ...written }) => ({
                  ...written,
                  id,
                  name,
                  when: `Asked ${ago(sentAt, now)}`,
                  link: portfolioUrl ? { href: portfolioUrl, label: shownAddress(portfolioUrl) } : undefined,
                  actions: <AnswerButtons id={id} name={name} />,
                }))}
              />
            ) : (
              <Text tone="muted">Nobody is waiting. When a student asks to become a mentor, it shows here.</Text>
            )}
            <More perStep={perAdminPage} shown={waiting.applications.length} found={waiting.found} href={mentorsPath({ q, more: people.steps, waiting: waiting.steps + 1 })} />
          </Section>
          {paused.length > 0 && (
            <Section title="Can't ask for sessions now" description={`They missed ${limits.missedSessions} sessions or more in ${limits.missedWithinDays} days. It ends by itself after ${limits.missedPauseDays} days, or at once when you say so.`}>
              <ItemList
                label="Members who can't ask for sessions now"
                items={paused.map(({ id, name, missed, until }) => ({ id, title: name, meta: `${missed} missed sessions · ${daysLeft(until, now)}`, actions: <PauseButton id={id} name={name} /> }))}
              />
            </Section>
          )}
        </Split>
      </Answers>
    </Page>
  );
}

/** Rounded up, so it never says that it ends sooner than it does. */
function daysLeft(until: Date, now: Date) {
  const days = Math.ceil((+until - +now) / 86_400_000);
  return days === 1 ? "ends within a day" : `ends in ${days} days`;
}
