import { Breadcrumb } from "@patria/platform-kit/parts/breadcrumb";
import { ButtonLink } from "@patria/platform-kit/parts/button";
import { CourseHeader } from "@patria/platform-kit/parts/course-header";
import { CourseLayout } from "@patria/platform-kit/parts/course-layout";
import { CourseOutline } from "@patria/platform-kit/parts/course-outline";
import { Page } from "@patria/platform-kit/parts/page";
import { Stack } from "@patria/platform-kit/parts/stack";
import { StartReading } from "@patria/platform-kit/parts/start-reading";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { catalogPath, coursePath, groupSessionsPath, idFrom, lessonPath, mentorPath } from "@/address";
import { assignmentsOf } from "@/server/assignments";
import { moreCourses, publishedCourse } from "@/server/courses";
import { upcomingGroupSessions } from "@/server/group-sessions";
import { pageTags } from "@/server/link-tags";
import { hasMentorPage } from "@/server/mentors";
import { siteName } from "@/site";
import { Practice } from "../../assignments/practice";
import { coverKind } from "../../cover";
import { GroupSessions } from "../../group-sessions/group-sessions";
import { More } from "../more";
import { SaveCourse } from "../save-course";
import { found, readerOf } from "../shared";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ course: string }> };

/** The course at this address. Old or missing words are sent on to the current ones. */
async function courseAt({ params }: Props) {
  const { course: part } = await params;
  const id = idFrom(part);
  const course = found(id === undefined ? undefined : await publishedCourse(id));
  // What address.ts makes has nothing to encode, so the address sent to always matches here.
  if (`/courses/${part}` !== coursePath(course)) redirect(coursePath(course));
  return course;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const course = await courseAt(props);
  const { title, description, author, cover } = course;
  // Apps show the title and the description, so the author is in the description.
  return pageTags({ path: coursePath(course), title, description: `By ${author}. ${description || `A free course on ${siteName}.`}`, cover: coverKind(cover) });
}

export default async function CoursePage(props: Props) {
  const course = await courseAt(props);
  const { author, authorId } = course;
  const [further, reader, aboutAuthor, group, assignments] = await Promise.all([moreCourses(course.id), readerOf(course.id), authorId !== null && hasMentorPage(authorId), upcomingGroupSessions({ courseId: course.id }), assignmentsOf(course.id)]);
  // A hidden topic has no filter to link to.
  const shown = further !== undefined && !further.topic.hidden;
  const lessons = course.chapters.flatMap((chapter) => chapter.lessons.map((lesson) => ({ id: lesson.id, title: lesson.title, href: lessonPath(course, lesson) })));
  return (
    <Page name="course" width="full" gap="sm">
      <Breadcrumb parents items={[{ label: "Catalog", href: catalogPath() }]} />
      <CourseLayout
        header={
          <CourseHeader
            id={course.id}
            title={course.title}
            description={course.description}
            topic={{ name: course.topic.name, href: shown ? catalogPath({ topic: course.topic.id }) : undefined }}
            level={{ name: course.level, href: catalogPath({ level: course.level }) }}
            // Their page as a mentor lists their courses too.
            author={{ name: author, href: authorId === null ? undefined : aboutAuthor ? mentorPath(authorId) : catalogPath({ author: authorId }) }}
            lessonCount={course.lessonCount}
            chapterCount={course.chapters.length}
            cover={coverKind(course.cover)}
            picture={course.picture}
            action={
              (lessons.length > 0 || reader) && (
                <Stack gap="sm">
                  {lessons.length > 0 && <StartReading course={course.id} lessons={lessons} finished={reader?.finished} />}
                  {reader && <SaveCourse id={course.id} saved={reader.saved} />}
                </Stack>
              )
            }
          />
        }
      >
        <Stack gap="xl">
          <CourseOutline
            course={course.id}
            chapters={course.chapters.map((chapter) => ({
              id: String(chapter.id),
              title: chapter.title,
              lessons: chapter.lessons.map((lesson) => ({ id: lesson.id, title: lesson.title, href: lessonPath(course, lesson), finished: reader?.finished.includes(lesson.id) })),
            }))}
            none={
              <>
                <ButtonLink variant="primary" href={catalogPath()}>
                  Browse the catalog
                </ButtonLink>
                {authorId && <ButtonLink href={catalogPath({ author: authorId })}>{`More by ${author}`}</ButtonLink>}
              </>
            }
          />
          <Practice course={course} assignments={assignments} />
          <GroupSessions title="Group sessions about this course" found={group} all={groupSessionsPath({ course: course.id })} zone="UTC" mentors />
        </Stack>
        <More found={further} />
      </CourseLayout>
    </Page>
  );
}
