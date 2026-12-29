import { assignmentPath, coursePath, groupSessionPath, groupSessionsPath, lessonPath, mentorPath, mentorsPath } from "../../address";
import { assignmentAddresses } from "../../server/assignments";
import { publishedAddresses } from "../../server/courses";
import { groupSessionAddresses } from "../../server/group-sessions";
import { shownMentors } from "../../server/mentors";
import { answer, mostAddresses, sitemapXml } from "../../server/search-files";
import { settings } from "../../server/settings";

// Read on every visit: the image is built without settings, and courses come and go.
export const dynamic = "force-dynamic";

export async function GET() {
  const { SITE_ADDRESS, OPEN_TO_SEARCH } = settings();
  if (OPEN_TO_SEARCH !== "yes") return answer("There is no sitemap while search engines are asked to stay out.\n", "text/plain", 404);
  const pages = ["/", mentorsPath(), groupSessionsPath(), "/privacy", ...(await shownMentors(mostAddresses)).map(({ id }) => mentorPath(id)), ...(await groupSessionAddresses(mostAddresses)).map(groupSessionPath)];
  // A row for each lesson, a course's rows together. The course's own page goes in before its first lesson.
  let last: number | undefined;
  for (const { course, lesson } of await publishedAddresses(mostAddresses)) {
    if (course.id !== last) pages.push(coursePath(course));
    last = course.id;
    if (lesson) pages.push(lessonPath(course, lesson));
  }
  for (const { course, ...assignment } of await assignmentAddresses(mostAddresses)) pages.push(assignmentPath(course, assignment));
  return answer(sitemapXml(SITE_ADDRESS, pages.slice(0, mostAddresses)), "application/xml");
}
