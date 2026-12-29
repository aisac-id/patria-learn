import { AnswerLine, Answers } from "@patria/platform-kit/parts/answer-line";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { CourseRows, type CourseRow } from "@patria/platform-kit/parts/course-rows";
import { CourseSketch } from "@patria/platform-kit/parts/course-sketch";
import { Invitation } from "@patria/platform-kit/parts/invitation";
import { MentorCard } from "@patria/platform-kit/parts/mentor-card";
import { MentorGrid } from "@patria/platform-kit/parts/mentor-grid";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { QuickFilter } from "@patria/platform-kit/parts/quick-filter";
import { Row } from "@patria/platform-kit/parts/row";
import { Section } from "@patria/platform-kit/parts/section";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import type { Metadata } from "next";
import { catalogPath, coursePath, lessonPath, mentorPath, mentorsPath } from "@/address";
import { savedBy, savedPerStep, startedBy } from "@/server/courses";
import { recommendedFor, upcomingOf } from "@/server/learning-hub";
import { memberOrSignIn } from "@/server/member";
import { savedMentorsOf } from "@/server/saved-mentors";
import { coverKind } from "../cover";
import { waitingFor } from "../my-sessions/words";
import { learningPages } from "./address";
import { Recommended } from "./recommended";
import { RemoveSaved } from "./remove-saved";
import { UpcomingSessions } from "./upcoming";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My learning" };

/** What they are in the middle of, and apart from that what else they saved. No course stands in both. */
async function coursesOf(memberId: string, steps: number) {
  const started = await startedBy(memberId);
  return { started, saved: await savedBy(memberId, steps, started.map(({ id }) => id)) };
}

/** A saved course with how far they are, and its next lesson one press away. */
const rowOf = (course: Awaited<ReturnType<typeof startedBy>>[number]): CourseRow => ({
  id: course.id,
  title: course.title,
  href: coursePath(course),
  author: course.author,
  when: course.lessonCount ? `${course.finished} of ${course.lessonCount} finished` : "no lessons yet",
  cover: coverKind(course.cover),
  picture: course.picture ?? undefined,
  actions: (
    <>
      {course.next && (
        <ButtonLink size="sm" variant="primary" href={lessonPath(course, course.next)}>
          {course.finished ? `Go on with lesson ${course.next.number}` : "Start reading"}
        </ButtonLink>
      )}
      <RemoveSaved id={course.id} title={course.title} />
    </>
  ),
});

export default async function MyLearningPage({ searchParams }: { searchParams: Promise<{ more?: string | string[] }> }) {
  const member = await memberOrSignIn("/my-learning");
  const now = new Date();
  const [{ started, saved }, upcoming, mentors, recommended] = await Promise.all([
    coursesOf(member.id, Number([(await searchParams).more].flat()[0])),
    upcomingOf(member, now),
    savedMentorsOf(member),
    recommendedFor(member),
  ]);
  const { courses, found, steps } = saved;
  const left = found - courses.length;
  return (
    <Page name="my-learning">
      <QuickFilter label="My learning pages" choices={learningPages("overview")} />
      <Answers>
        <PageHeader title="My learning" description="Where you are and what comes next, on all your devices. Only you see this." />
        <AnswerLine />
        {started.length > 0 && (
          <Section title="Continue learning">
            <CourseRows label="Continue learning" wideActions rows={started.map(rowOf)} />
          </Section>
        )}
        {upcoming.length > 0 && (
          <Section
            title="Upcoming sessions"
            description={waitingFor(upcoming.flatMap((each) => (each.group ? [] : [each.session])))}
            action={
              <TextLink alone href="/my-sessions">
                All my sessions
              </TextLink>
            }
          >
            <UpcomingSessions sessions={upcoming} now={now} />
          </Section>
        )}
        {courses.length > 0 && (
          <Section title="Saved courses">
            <CourseRows
              label="Saved courses"
              wideActions
              rows={courses.map(rowOf)}
              more={
                found > savedPerStep
                  ? { shown: `Showing ${courses.length} of ${found}`, next: left > 0 ? { href: `/my-learning?more=${steps + 1}`, label: `Show ${Math.min(savedPerStep, left)} more` } : undefined }
                  : undefined
              }
            />
          </Section>
        )}
        {!started.length && !courses.length && (
          <Invitation
            title="You have not saved a course yet"
            description="Open a course and press “Save course”. Then you find it here, also on your other devices. If you would rather talk to someone first, ask a mentor for a session."
            action={
              <Row>
                <ButtonLink variant="primary" href={catalogPath()}>
                  Browse the catalog
                </ButtonLink>
                <ButtonLink href={mentorsPath({ open: true })}>Find a mentor</ButtonLink>
              </Row>
            }
            aside={<CourseSketch title="A course you like" faint author="Its author" />}
          />
        )}
        {mentors.length > 0 && (
          <Section title="Saved mentors">
            <MentorGrid>
              {mentors.map((mentor) => (
                // Straight to the free times, when there may be some.
                <MentorCard key={mentor.id} {...mentor} href={`${mentorPath(mentor.id)}${mentor.open ? "#book" : ""}`} headingLevel={3} />
              ))}
            </MentorGrid>
          </Section>
        )}
        <Recommended found={recommended} />
      </Answers>
    </Page>
  );
}
