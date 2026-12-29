import type { Waiting } from "../../server/waiting";

const waits = (label: string, amount: number) => (amount ? `${label}, ${amount} waiting` : label);

/** The links between a mentor's own pages. A number says that someone waits for an answer. */
export const mentorPages = (here: "sessions" | "group" | "questions" | "work" | "page" | "offer" | "hours", { sessions, questions, work }: Waiting) => [
  { label: waits("Sessions", sessions), href: "/my-mentorship", current: here === "sessions" },
  { label: "Group sessions", href: "/my-mentorship/group-sessions", current: here === "group" },
  { label: waits("Questions", questions), href: "/my-mentorship/questions", current: here === "questions" },
  { label: waits("Work", work), href: "/my-mentorship/work", current: here === "work" },
  { label: "My page", href: "/my-mentorship/profile", current: here === "page" },
  { label: "What I offer", href: "/my-mentorship/session-types", current: here === "offer" },
  { label: "My hours", href: "/my-mentorship/availability", current: here === "hours" },
];
