import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { coursePath, groupSessionsPath, idFrom, mentorPath, mentorsPath } from "@/address";
import { publishedCourse } from "@/server/courses";
import { countGroupSessions, groupSessionsPerStep, upcomingGroupSessions } from "@/server/group-sessions";
import { pageTags } from "@/server/link-tags";
import { publicMentor } from "@/server/mentors";
import { listTopics } from "@/server/topics";
import { Rows } from "../group-sessions/rows";
import { More } from "../more";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** What the address asks for. A topic, mentor or course that isn't there is a 404, as on the lists of those. */
const asked = cache(async (searchParams: Props["searchParams"]) => {
  const [query, topics] = await Promise.all([searchParams, listTopics()]);
  const first = (name: string) => [query[name]].flat()[0];
  const topic = topics.find((each) => String(each.id) === first("topic"));
  if (first("topic") !== undefined && !topic) notFound();
  const mentor = first("mentor") === undefined ? undefined : ((await publicMentor(first("mentor")!)) ?? notFound());
  const courseId = idFrom(first("course"));
  const course = first("course") === undefined ? undefined : ((courseId === undefined ? undefined : await publishedCourse(courseId)) ?? notFound());
  return { topics, topic, mentor, course, more: Number(first("more")) };
});

const about = ({ topic, mentor, course }: Awaited<ReturnType<typeof asked>>) => [topic && `about ${topic.name}`, mentor && `with ${mentor.name}`, course && `about the course “${course.title}”`].filter(Boolean).join(" ");

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const what = await asked(searchParams);
  return pageTags({
    path: groupSessionsPath({ topic: what.topic?.id, mentor: what.mentor?.id, course: what.course?.id }),
    title: ["Group sessions", about(what)].filter(Boolean).join(" "),
    description: "Live sessions of a mentor with many. Take a seat and join the call.",
  });
}

export default async function GroupSessionsPage({ searchParams }: Props) {
  const what = await asked(searchParams);
  const { topics, topic, mentor, course } = what;
  const now = new Date();
  const [{ sessions, total, steps }, counts] = await Promise.all([upcomingGroupSessions({ topicId: topic?.id, mentorId: mentor?.id, courseId: course?.id, steps: what.more }, now), countGroupSessions(now)]);
  const only = { topic: topic?.id, mentor: mentor?.id, course: course?.id };
  const filtered = Boolean(topic || mentor || course);
  return (
    <Page name="group-sessions" width="medium" gap="md">
      <PageHeader
        title="Group sessions"
        description="A mentor explains something live, and everyone with a seat can ask. Taking one is free."
        meta={
          <>
            {mentor && <TextLink alone href={mentorPath(mentor.id)}>{`Only with ${mentor.name}`}</TextLink>}
            {course && <TextLink alone href={coursePath(course)}>{`Only about “${course.title}”`}</TextLink>}
          </>
        }
        action={<ButtonLink href={mentorsPath()}>All mentors</ButtonLink>}
      />
      {/* The counts are of all sessions, so they would be wrong next to those of one mentor or course. */}
      {counts.all > 0 && !mentor && !course && (
        <QuickFilter
          label="Topics"
          choices={[
            { label: "All topics", href: groupSessionsPath(), count: counts.all, current: !topic },
            ...topics.filter(({ id }) => counts.topics.has(id) || id === topic?.id).map(({ id, name }) => ({ label: name, href: groupSessionsPath({ topic: id }), count: counts.topics.get(id) ?? 0, current: id === topic?.id })),
          ]}
        />
      )}
      {total > 0 ? (
        <Rows label="Group sessions" sessions={sessions} zone="UTC" now={now} headingLevel={2} />
      ) : (
        <StateMessage
          kind="empty"
          headingLevel={2}
          title={filtered ? `No group session ${about(what)} is ahead` : "No group session is ahead"}
          description={filtered && counts.all > 0 ? "There are others." : "When a mentor plans one, it shows here. You can also ask a mentor for a session of your own."}
          action={filtered && counts.all > 0 ? <ButtonLink href={groupSessionsPath()}>Show all group sessions</ButtonLink> : <ButtonLink href={mentorsPath({ open: true })}>Find a mentor</ButtonLink>}
        />
      )}
      <More shown={sessions.length} found={total} perStep={groupSessionsPerStep} href={groupSessionsPath({ ...only, more: steps + 1 })} />
    </Page>
  );
}
