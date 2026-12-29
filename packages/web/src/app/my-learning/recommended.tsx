import { CourseCard } from "@patria/platform-kit/parts/course-card";
import { CourseGrid } from "@patria/platform-kit/parts/course-grid";
import { MentorCard } from "@patria/platform-kit/parts/mentor-card";
import { MentorGrid } from "@patria/platform-kit/parts/mentor-grid";
import { Section } from "@patria/platform-kit/parts/section";
import { Stack } from "@patria/platform-kit/parts/stack";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import { coursePath, mentorPath } from "@/address";
import type { recommendedFor } from "@/server/learning-hub";
import { coverKind } from "../cover";

type Found = Awaited<ReturnType<typeof recommendedFor>>;
const why: Record<Found["from"], { said: string; link: string }> = {
  topics: { said: "From the topics you picked.", link: "Change my topics" },
  newest: { said: "The newest courses, and mentors who take sessions. Pick a few topics, and you see here what fits them.", link: "Pick my topics" },
  "none-left": { said: "There is nothing else in your topics now. These are the newest of the others.", link: "Change my topics" },
};

/** A few courses and mentors that may fit. Nothing while there are none. */
export function Recommended({ found: { courses, mentors, from } }: { found: Found }) {
  if (!courses.length && !mentors.length) return null;
  return (
    <Section
      title="Recommended for you"
      description={why[from].said}
      action={
        <TextLink alone href="/settings">
          {why[from].link}
        </TextLink>
      }
    >
      <Stack gap="lg">
        {courses.length > 0 && (
          <CourseGrid fill rows={courses.length < 3}>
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
                headingLevel={3}
              />
            ))}
          </CourseGrid>
        )}
        {mentors.length > 0 && (
          <MentorGrid>
            {mentors.map((mentor) => (
              <MentorCard key={mentor.id} {...mentor} href={mentorPath(mentor.id)} headingLevel={3} />
            ))}
          </MentorGrid>
        )}
      </Stack>
    </Section>
  );
}
