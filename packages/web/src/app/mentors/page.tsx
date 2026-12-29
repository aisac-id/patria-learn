import { ButtonLink } from "@patria/platform-kit/parts/button";
import { FilterBar } from "@patria/platform-kit/parts/filter-bar";
import { MentorCard } from "@patria/platform-kit/parts/mentor-card";
import { MentorGrid } from "@patria/platform-kit/parts/mentor-grid";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { Pagination } from "@patria/platform-kit/parts/pagination";
import { PickMenu } from "@patria/platform-kit/parts/pick-menu";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { NothingFound, ResultsHeader } from "@patria/platform-kit/parts/results";
import { Row } from "@patria/platform-kit/parts/row";
import { SearchBox } from "@patria/platform-kit/parts/search-box";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { groupSessionsPath, mentorPath, mentorsPath } from "@/address";
import { cleanSearch } from "@/server/courses";
import { pageTags } from "@/server/link-tags";
import { countMentors, listMentors } from "@/server/mentors";
import { listTopics } from "@/server/topics";
import { siteName } from "@/site";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const topicsOnce = cache(listTopics);
// The tags and the page need the same list, so it is asked for once.
const listOnce = cache((topicId: number | undefined, openOnly: boolean, search: string, page: number) => listMentors({ topicId, openOnly, search, page }));

/** What the address asks for, read as the catalog reads its own: a topic that the filter doesn't have is a 404. */
async function asked({ searchParams }: Props) {
  const [query, topics] = await Promise.all([searchParams, topicsOnce()]);
  const first = (name: string) => [query[name]].flat()[0];
  const topic = topics.find((each) => String(each.id) === first("topic"));
  if (first("topic") !== undefined && !topic) notFound();
  return { topics, topic, q: cleanSearch(first("q") ?? ""), open: first("only") === "open", page: Number(first("page")) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { topic, q, open, page } = await asked(props);
  // Who is open changes by the day, so like a search it is only a way to look, and not an address of its own.
  const shown = q || open ? 1 : (await listOnce(topic?.id, open, q, page)).page;
  const tags = await pageTags({
    path: mentorsPath({ topic: topic?.id, page: shown }),
    title: topic ? `${topic.name} mentors` : "Mentors",
    description: `People from Patria Developer who help you with ${topic ? topic.name : "what you are learning"}.`,
  });
  // As on the catalog: anyone could put their own words in a link preview.
  return q ? { ...tags, title: { absolute: `Search mentors: ${q} · ${siteName}` } } : tags;
}

const counted = (count: number) => `${count} mentor${count === 1 ? "" : "s"}`;
const askToBecomeOne = <ButtonLink href="/become-a-mentor">Become a mentor</ButtonLink>;

export default async function MentorsPage(props: Props) {
  const { topics, topic, q, open, page } = await asked(props);
  const [list, counts] = await Promise.all([listOnce(topic?.id, open, q, page), countMentors(q)]);
  const header = <PageHeader title="Mentors" description="People from Patria Developer who help you with what you are learning." action={<ButtonLink href={groupSessionsPath()}>Group sessions</ButtonLink>} />;
  // Nothing found may also mean there is nothing to find.
  if (!counts.all.total && !(q && (await countMentors()).all.total)) {
    return (
      <Page name="mentors">
        {header}
        <StateMessage kind="empty" title="No mentors yet" description="The first ones will show up here." action={askToBecomeOne} />
      </Page>
    );
  }

  const now = { topic: topic?.id, q, open };
  /** How many mentors a choice would show, with the words and the other filter as they are. */
  const amount = (topicId?: number, openOnly = open) => (topicId === undefined ? counts.all : counts.topics.get(topicId))?.[openOnly ? "open" : "total"] ?? 0;
  const where = `${topic ? ` in ${topic.name}` : ""}${q ? ` for “${q}”` : ""}`;
  return (
    <Page name="mentors" width="full" gap="sm">
      {header}
      <FilterBar
        topics={
          <QuickFilter
            label="Topics"
            choices={[
              { label: "All topics", href: mentorsPath({ ...now, topic: undefined }), count: amount(), current: !topic },
              ...topics.map(({ id, name }) => ({ label: name, href: mentorsPath({ ...now, topic: id }), count: amount(id), current: id === topic?.id })),
            ]}
          />
        }
        search={<SearchBox action={mentorsPath()} label="Search mentors" defaultValue={q} keep={{ ...(topic && { topic: String(topic.id) }), ...(open && { only: "open" }) }} />}
        picks={
          <PickMenu
            label="Show"
            listLabel="Which mentors"
            choices={[
              { label: "Everyone", href: mentorsPath({ ...now, open: false }), count: amount(topic?.id, false), current: !open },
              { label: "Only open", href: mentorsPath({ ...now, open: true }), count: amount(topic?.id, true), current: open },
            ]}
          />
        }
      />
      {list.total ? (
        <>
          <ResultsHeader title={`${counted(list.total)}${open ? " open for sessions" : ""}${where}`} back={topic || q || open ? { label: "Show all mentors", href: mentorsPath() } : undefined} />
          <MentorGrid>
            {list.mentors.map((mentor) => (
              <MentorCard key={mentor.id} {...mentor} href={mentorPath(mentor.id)} headingLevel={3} />
            ))}
          </MentorGrid>
          <Row justify="end">
            <Pagination page={list.page} pageCount={list.pageCount} hrefFor={(to) => mentorsPath({ ...now, page: to })} />
          </Row>
        </>
      ) : (
        <Nothing topic={topic} q={q} open={open} closed={amount(topic?.id, false)} everywhere={amount(undefined)} />
      )}
    </Page>
  );
}

/** An empty result says what was asked, and offers the way out. `closed`: how many there are without "Only open". `everywhere`: in all topics. */
function Nothing({ topic, q, open, closed, everywhere }: { topic?: { id: number; name: string }; q: string; open: boolean; closed: number; everywhere: number }) {
  const showAll = <ButtonLink href={mentorsPath()}>Show all mentors</ButtonLink>;
  if (open && closed > 0) {
    return (
      <NothingFound
        message={`${q ? `Of the mentors who match “${q}”` : topic ? `Of the mentors in ${topic.name}` : "Of all mentors"}, nobody is open for sessions now.`}
        actions={
          <>
            <ButtonLink variant="primary" href={mentorsPath({ topic: topic?.id, q })}>{`Show ${counted(closed)} who ${closed === 1 ? "is" : "are"} closed`}</ButtonLink>
            {showAll}
          </>
        }
      />
    );
  }
  if (!q) {
    return (
      <NothingFound
        message={`Nobody helps with ${topic?.name ?? "this"} yet.`}
        actions={
          <>
            {askToBecomeOne}
            {showAll}
          </>
        }
      />
    );
  }
  return (
    <NothingFound
      message={`No mentor matches “${q}”${topic ? " here" : ""}.`}
      actions={
        <>
          {topic && everywhere > 0 && <ButtonLink variant="primary" href={mentorsPath({ q, open })}>{`Search all topics: ${counted(everywhere)}`}</ButtonLink>}
          <ButtonLink href={mentorsPath({ topic: topic?.id, open })}>Clear search</ButtonLink>
        </>
      }
    />
  );
}
