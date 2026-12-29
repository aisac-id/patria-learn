/** Why a course or a mentor wasn't saved or removed, or a lesson not marked or bookmarked, in words. */
import type { Changed } from "../../change";
import { limits } from "../../limits";

export type Why = Extract<Changed<object>, { ok: false }>["why"];

const refused = (gone: string) => (why: Why) => {
  if (why === "signed-out") return "You're signed out. Sign in again, then try again.";
  if (why === "gone") return gone;
  // Only for mentors: courses have no limit.
  if (why === "too-many") return `You saved ${limits.savedMentors} mentors, and that is the most. Remove one first.`;
  if (why === "offline") return "No answer from the site. Check your connection and try again.";
  return "That didn't work. Reload the page and try again.";
};
export const saveRefused = refused("This course isn't published any more.");
export const mentorRefused = refused("This mentor has no page any more.");
export const lessonRefused = refused("This lesson isn't published any more.");
