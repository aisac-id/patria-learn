/**
 * The addresses of the site's pages. The number finds the page, and the words after it are only there to read,
 * so a link keeps working after a rename and when its end got cut off. docs/decisions/009-addresses.md
 */
type Named = { id: number; title: string };

const words = (title: string) =>
  title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-$/, "");
/** "12-intro-to-git". Only the number when the title has no Latin letters. */
const segment = ({ id, title }: Named) => [id, words(title)].filter(Boolean).join("-");

export const coursePath = (course: Named) => `/courses/${segment(course)}`;
export const lessonPath = (course: Named, lesson: Named) => `${coursePath(course)}/${segment(lesson)}`;

/** A mentor's page. It names them as `?author=` does. */
export const mentorPath = (memberId: string) => `/mentors/${memberId}`;

/** Where a session with them about one lesson of theirs is asked for. */
export const askAboutPath = (memberId: string, { course, lesson }: { course: number; lesson: number }) => `${mentorPath(memberId)}?course=${course}&lesson=${lesson}`;

/** The sessions for many that are ahead, with only what isn't the default in its address. */
export function groupSessionsPath({ topic, mentor, course, more = 1 }: { topic?: number; mentor?: string; course?: number; more?: number } = {}) {
  const query = new URLSearchParams();
  if (topic) query.set("topic", String(topic));
  if (mentor) query.set("mentor", mentor);
  if (course) query.set("course", String(course));
  if (more > 1) query.set("more", String(more));
  return query.size ? `/sessions?${query}` : "/sessions";
}
/** One of them. Its words are only there to read, as a course's are. */
export const groupSessionPath = (session: Named) => `/sessions/${segment(session)}`;
/** Where its mentor changes it, and where a member takes a seat or gives it up. */
export const groupSessionApi = (session: number) => `/api/group-sessions/${session}`;
export const seatPath = (session: number) => `${groupSessionApi(session)}/seat`;
/** An assignment of a course, for everyone. Its words are only there to read. */
export const assignmentPath = (course: Named, assignment: Named) => `${coursePath(course)}/assignments/${segment(assignment)}`;
/** Where its author changes or deletes one. */
export const assignmentApi = (assignment: number) => `/api/assignments/${assignment}`;
/** Where a student hands in work for an assignment or takes it back, and where the author of the course says what they think of it. */
export const workApi = (assignment: number) => `${assignmentApi(assignment)}/work`;
export const feedbackApi = (work: number) => `/api/work/${work}`;
/** Where a session with the author about that work is asked for. */
export const askAboutWorkPath = (memberId: string, assignment: number) => `${mentorPath(memberId)}?work=${assignment}`;
/** Where a member saves a mentor, and forgets them again. */
export const savedMentorApi = (mentor: string) => `/api/my-learning/mentors/${encodeURIComponent(mentor)}`;

/** Where a question under a lesson is asked, and where one is taken back, answered or hidden. */
export const askPath = (lesson: number) => `/api/lessons/${lesson}/questions`;
export const questionPath = (question: number) => `/api/questions/${question}`;

/** Where a session is confirmed, declined, cancelled, completed or agreed to. */
export const bookingPath = (booking: number) => `/api/mentorship/bookings/${booking}`;

/** Where a session gets another time, and the page to pick one. */
export const bookingTimePath = (booking: number) => `${bookingPath(booking)}/time`;
export const movePath = (booking: number) => `/move-session/${booking}`;

/** Where a student says how a session was. */
export const reviewPath = (booking: number) => `${bookingPath(booking)}/review`;

/** A confirmed session as a file for a calendar. */
export const calendarPath = (booking: number) => `${bookingPath(booking)}/calendar.ics`;

/** The list of mentors, with only what isn't the default in its address. */
export function mentorsPath({ topic, q, open, page = 1 }: { topic?: number; q?: string; open?: boolean; page?: number } = {}) {
  const query = new URLSearchParams();
  if (topic) query.set("topic", String(topic));
  if (q) query.set("q", q);
  if (open) query.set("only", "open");
  if (page > 1) query.set("page", String(page));
  return query.size ? `/mentors?${query}` : "/mentors";
}

/** The number at the start of a part of an address, or undefined when it can't be one of ours. */
export function idFrom(part: string | undefined): number | undefined {
  const id = Number(/^([1-9]\d{0,9})(?:-|$)/.exec(part ?? "")?.[1]);
  // The largest number the database can hold in an id.
  return id <= 2_147_483_647 ? id : undefined;
}

/** Another order than the usual one: for a search the closest first, and otherwise the newest. */
export const sorts = ["newest", "title", "short"] as const;
export type Sort = (typeof sorts)[number];

/**
 * The member an address names, or undefined when it can't be one of ours. A member is named by their id: it is made of
 * random letters, so it says nothing about them, and it stays when their name or email changes.
 */
export const authorFrom = (value: string | undefined) => (/^[A-Za-z0-9_-]{1,64}$/.test(value ?? "") ? value : undefined);

type Asked = { author?: string; topic?: number; level?: string; q?: string; sort?: Sort; page?: number };

/** The catalog, with only what isn't the default in its address. */
export function catalogPath({ author, topic, level, q, sort, page = 1 }: Asked = {}) {
  const query = new URLSearchParams();
  if (author) query.set("author", author);
  if (topic) query.set("topic", String(topic));
  if (level) query.set("level", level.toLowerCase());
  if (q) query.set("q", q);
  // Without a search, the newest come first anyway.
  if (sort && (q || sort !== "newest")) query.set("sort", sort);
  if (page > 1) query.set("page", String(page));
  return query.size ? `/?${query}` : "/";
}

/**
 * Where `?next=` may lead: an address on this site, or the catalog. A browser reads `//host`, `/\host` and a path with
 * a tab or a new line in it as another site, so those are refused, also after `..` is worked out.
 */
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    if (/[\\\p{Cc}]/u.test(value) || /[\\\p{Cc}]/u.test(decodeURIComponent(value))) return "/";
    const { pathname, search, hash } = new URL(value, "http://site.invalid");
    // Written the way an address is sent, so it fits in a header whatever letters it has.
    return pathname.startsWith("//") ? "/" : pathname + search + hash;
  } catch {
    return "/";
  }
}

/** The sign-in page, which leads on to `next` afterwards. */
export function signInPath(next?: unknown) {
  const to = safeNext(next);
  return to === "/" ? "/sign-in" : `/sign-in?next=${encodeURIComponent(to)}`;
}

/** Where signing in leads: to `next` at once, or for a new member after a few questions. */
export function onboardingPath(next?: unknown) {
  const to = safeNext(next);
  if (/^\/onboarding(?=[?#]|$)/.test(to)) return to;
  return to === "/" ? "/onboarding" : `/onboarding?next=${encodeURIComponent(to)}`;
}

/** An uploaded picture. */
export const imagePath = (id: string) => `/images/${id}`;
/** An uploaded file, to download. `name` is what the download is called: the name readers see on its card. */
export const filePath = (id: string, name = "") => `/files/${id}${name ? `?name=${encodeURIComponent(name)}` : ""}`;
