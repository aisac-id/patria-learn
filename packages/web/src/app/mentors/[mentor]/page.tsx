import { Breadcrumb } from "@patria/platform-kit/parts/breadcrumb";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { CourseCard } from "@patria/platform-kit/parts/course-card";
import { CourseGrid } from "@patria/platform-kit/parts/course-grid";
import { CourseLayout } from "@patria/platform-kit/parts/course-layout";
import { MentorHeader } from "@patria/platform-kit/parts/mentor-header";
import { Page } from "@patria/platform-kit/parts/page";
import { ReviewRows } from "@patria/platform-kit/parts/review-rows";
import { Section } from "@patria/platform-kit/parts/section";
import { Stack } from "@patria/platform-kit/parts/stack";
import { StateMessage } from "@patria/platform-kit/parts/state-message";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import type { Metadata } from "next";
import { catalogPath, coursePath, groupSessionsPath, idFrom, mentorPath, mentorsPath } from "@/address";
import { ago } from "@/ago";
import { wantsMail } from "@/server/account";
import { mentorStarts } from "@/server/availability";
import { askingFor } from "@/server/bookings";
import { lessonBy, listPublished } from "@/server/courses";
import { upcomingGroupSessions } from "@/server/group-sessions";
import { pageTags } from "@/server/link-tags";
import { sendsMail } from "@/server/mail";
import { publicMentor } from "@/server/mentors";
import { reviewsOf, reviewsPerStep } from "@/server/reviews";
import { savedMentor } from "@/server/saved-mentors";
import { offeredBy } from "@/server/session-types";
import { listTopics } from "@/server/topics";
import { workToTalkAbout } from "@/server/work";
import { siteName } from "@/site";
import { zoneName } from "@/time-zone";
import { found } from "../../courses/shared";
import { coverKind } from "../../cover";
import { GroupSessions } from "../../group-sessions/group-sessions";
import { More } from "../../more";
import { readerOrVisitor } from "../../reader";
import { BookSession } from "./book-session";
import { SaveMentor } from "./save-mentor";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ mentor: string }>; searchParams: Promise<Partial<Record<"reviews" | "course" | "lesson" | "work", string | string[]>>> };

/** The mentor at this address. Suspended, without the role, without a page or nobody at all: each is the same 404. */
const mentorAt = async ({ params }: Pick<Props, "params">) => found(await publicMentor((await params).mentor));

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { id, name, headline } = await mentorAt(props);
  return pageTags({ path: mentorPath(id), title: name, description: `A mentor on ${siteName}. ${headline}` });
}

export default async function MentorPage(props: Props) {
  const mentor = await mentorAt(props);
  const member = await readerOrVisitor("A mentor's page");
  const own = member?.id === mentor.id;
  const asked = await props.searchParams;
  const first = (value: string | string[] | undefined) => [value].flat()[0];
  const types = own || !mentor.open ? [] : await offeredBy(mentor.id);
  const lengths = types.length ? types.map(({ minutes }) => minutes) : [mentor.sessionMinutes];
  const [{ courses, total }, listed, starts, asking, said, about, group, kept, work] = await Promise.all([
    listPublished({ author: mentor.id }),
    listTopics(),
    own ? {} : mentorStarts(mentor.id, lengths),
    member && !own ? askingFor(member, mentor.id) : undefined,
    reviewsOf(mentor.id, Number(first(asked.reviews))),
    // Whoever comes from a lesson wants to talk about that.
    lessonBy(mentor.id, idFrom(first(asked.course)), idFrom(first(asked.lesson))),
    upcomingGroupSessions({ mentorId: mentor.id }),
    member && !own ? savedMentor(member, mentor.id) : undefined,
    // Or from what they handed in.
    member && !own ? workToTalkAbout(member, mentor.id, idFrom(first(asked.work))) : undefined,
  ]);
  const booking = mentor.open && (
    <ButtonLink href="#book" variant="primary">
      Book a session
    </ButtonLink>
  );
  // Only while nobody can book them, and only a mail that would really come.
  const offersMail = member !== undefined && sendsMail() && Object.values<number[]>(starts).every((all) => !all.length) && (await wantsMail(member));
  return (
    <Page name="mentor" width="full" gap="sm">
      <Breadcrumb parents items={[{ label: "Mentors", href: mentorsPath() }]} />
      <CourseLayout
        header={
          <MentorHeader
            name={mentor.name}
            headline={mentor.headline}
            about={mentor.bio}
            // The list has no filter for a topic that an admin hid.
            topics={mentor.topics.map(({ id, name }) => ({ name, href: listed.some((topic) => topic.id === id) ? mentorsPath({ topic: id }) : undefined }))}
            languages={mentor.languages}
            timeZone={zoneName(mentor.timeZone)}
            sessionCount={said.completed}
            open={mentor.open}
            action={
              own ? (
                <ButtonLink href="/my-mentorship/profile">Change my page</ButtonLink>
              ) : kept ? (
                <SaveMentor key={member!.id} mentor={{ id: mentor.id, name: mentor.name }} {...kept} offersMail={offersMail}>
                  {booking}
                </SaveMentor>
              ) : (
                booking
              )
            }
          />
        }
      >
        <Stack gap="xl">
          {/* What to write or bring is for members, as what to know before they ask is. */}
          {!own && <BookSession mentor={{ ...mentor, types: member ? types : types.map((type) => ({ ...type, intake: "" })) }} starts={starts} about={about} work={work} member={member && asking && { id: member.id, ...asking }} />}
          <GroupSessions title="Group sessions" found={group} all={groupSessionsPath({ mentor: mentor.id })} zone={mentor.timeZone} />
          {said.total > 0 && (
            <Section id="reviews" title="What students say">
              <ReviewRows label="What students say" rows={said.reviews.map(({ id, name, tags, comment, at }) => ({ id, name, tags, text: comment, when: ago(at) }))} />
              <More shown={said.reviews.length} found={said.total} perStep={reviewsPerStep} href={`${mentorPath(mentor.id)}?reviews=${said.steps + 1}#reviews`} />
            </Section>
          )}
          <Section title="Courses" action={total > courses.length && <TextLink alone href={catalogPath({ author: mentor.id })}>{`All ${total} courses`}</TextLink>}>
            {courses.length > 0 ? (
              <CourseGrid fill rows={courses.length <= 3}>
                {courses.map((course) => (
                  <CourseCard
                    key={course.id}
                    title={course.title}
                    href={coursePath(course)}
                    description={course.description}
                    topic={course.topic.name}
                    level={course.level}
                    author={{ name: course.author }}
                    lessonCount={course.lessonCount}
                    cover={coverKind(course.cover)}
                    picture={course.picture}
                    seed={course.id}
                    transitionName={`course-${course.id}`}
                    headingLevel={3}
                  />
                ))}
              </CourseGrid>
            ) : (
              <StateMessage kind="empty" headingLevel={3} title="No courses yet" description={`When ${mentor.name} publishes one, it shows here.`} />
            )}
          </Section>
        </Stack>
      </CourseLayout>
    </Page>
  );
}
