/** The list of what a new mentor does first, in words. */
import type { SetupStep } from "@patria/platform-kit/parts/setup-checklist";
import type { Changed } from "../../change";
import type { MentorSetup } from "../../server/mentor-setup";

export function setupSteps({ page, topic, hours, open, course }: Omit<MentorSetup, "hidden">): SetupStep[] {
  return [
    page && !topic
      ? { label: "Pick a topic on my mentor page", hint: "So students who look for that topic find you.", done: false, href: "/my-mentorship/profile" }
      : { label: "Make my mentor page", hint: "Who you are, and the topics you can help with.", done: page, href: "/my-mentorship/profile" },
    { label: "Say when I have time", hint: page ? "The hours of a week. Students pick one of them." : "The hours of a week. This comes after your page.", done: hours, href: "/my-mentorship/availability" },
    { label: "Open for new sessions", hint: "On your mentor page, once you are ready for the first request.", done: open, href: "/my-mentorship/profile" },
    { label: "Write a course", hint: "Your name on it leads readers to your page.", done: course, optional: true, href: "/my-courses/new" },
  ];
}

type Why = Extract<Changed<object>, { ok: false }>["why"];
/** Why the list is still there. */
export const hideNo = (why: Why) =>
  why === "offline"
    ? "The site didn't answer, so the list is still here. Check your connection and try again."
    : why === "signed-out"
      ? "The list is still here, because you're signed out. Reload the page to sign in again."
      : "The list is still here. Something went wrong. Reload the page and try again.";
