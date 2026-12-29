/** What the page for a new member offers, where it leads, and what it says about a "no". */
import type { Changed } from "../../change";

export const wishes = [
  { value: "learn", label: "Learn", hint: "Read courses, and ask a mentor for a session." },
  { value: "teach", label: "Teach", hint: "Write courses and help students. You ask to become a mentor first, and an admin reads it." },
] as const;
export type Wish = (typeof wishes)[number]["value"];

const askToTeach = "/become-a-mentor";
/** What is chosen at first, by where they were going when they signed in. */
export const wishAt = (to: string): Wish => (to === askToTeach ? "teach" : "learn");
/** Where the button leads. */
export const goesTo = (wish: Wish, to: string) => (wish === "teach" ? askToTeach : to);

export type Why = Extract<Changed<object>, { ok: false }>["why"];

/** Why nothing was saved. What was chosen is still there. */
export function onboardingNo(why: Why) {
  switch (why) {
    case "offline":
      return "The site didn't answer. Check your connection, then press the button again.";
    case "signed-out":
      return "Not saved. You're signed out. Reload the page to sign in again.";
    case "invalid":
      return "Not saved. A topic you picked isn't on the list any more. Reload the page.";
    case "other-site":
      return "Not saved. This page was opened at another address than the site's own.";
    default:
      return "Not saved. Something went wrong. Try again, or go on with a link at the top of the page.";
  }
}
