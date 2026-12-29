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
import { unstable_rethrow } from "next/navigation";
import { catalogPath, coursePath, idFrom, mentorPath, mentorsPath } from "@/address";
import { ago } from "@/ago";
import { mentorStarts } from "@/server/availability";
import { askingFor } from "@/server/bookings";
import { lessonBy, listPublished } from "@/server/courses";
import { pageTags } from "@/server/link-tags";
import { currentMember } from "@/server/member";
import { publicMentor } from "@/server/mentors";
import { reviewsOf, reviewsPerStep } from "@/server/reviews";
import { offeredBy } from "@/server/session-types";
import { listTopics } from "@/server/topics";
import { whatWentWrong } from "@/server/what-went-wrong";
import { siteName } from "@/site";
import { zoneName } from "@/time-zone";
import { found } from "../../courses/shared";
import { coverKind } from "../../cover";
import { More } from "../../more";
import { BookSession } from "./book-session";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ mentor: string }>; searchParams: Promise<Partial<Record<"reviews" | "course" | "lesson", string | string[]>>> };

/** The mentor at this address. Suspended, without the role, without a page or nobody at all: each is the same 404. */
const mentorAt = async ({ params }: Pick<Props, "params">) => found(await publicMentor((await params).mentor));

/** Who looks at the page. When that can't be told it is shown as to a visitor. */
async function reader() {
  try {
    return await currentMember();
  } catch (error) {
    unstable_rethrow(error);
    console.error("A mentor's page couldn't tell who reads it:", whatWentWrong(error));
    return undefined;
  }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { id, name, headline } = await mentorAt(props);
  return pageTags({ path: mentorPath(id), title: name, description: `A mentor on ${siteName}. ${headline}` });
}

export default async function MentorPage(props: Props) {
  const mentor = await mentorAt(props);
  const member = await reader();
  const own = member?.id === mentor.id;
  const asked = await props.searchParams;
  const first = (value: string | string[] | undefined) => [value].flat()[0];
  const types = own || !mentor.open ? [] : await offeredBy(mentor.id);
  const lengths = types.length ? types.map(({ minutes }) => minutes) : [mentor.sessionMinutes];
  const [{ courses, total }, listed, starts, asking, said, about] = await Promise.all([
    listPublished({ author: mentor.id }),
    listTopics(),
    own ? {} : mentorStarts(mentor.id, lengths),
    member && !own ? askingFor(member, mentor.id) : undefined,
    reviewsOf(mentor.id, Number(first(asked.reviews))),
    // Whoever comes from a lesson wants to talk about that.
    lessonBy(mentor.id, idFrom(first(asked.course)), idFrom(first(asked.lesson))),
  ]);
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
              ) : (
                mentor.open && (
                  <ButtonLink href="#book" variant="primary">
                    Book a session
                  </ButtonLink>
                )
              )
            }
          />
        }
      >
        <Stack gap="xl">
          {/* What to write or bring is for members, as what to know before they ask is. */}
          {!own && <BookSession mentor={{ ...mentor, types: member ? types : types.map((type) => ({ ...type, intake: "" })) }} starts={starts} about={about} member={member && asking && { id: member.id, ...asking }} />}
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
