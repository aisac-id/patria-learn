/** The links between a mentor's own pages. The number says that students wait for an answer. */
export const mentorPages = (here: "sessions" | "page" | "offer" | "hours", waiting: number) => [
  { label: waiting ? `Sessions, ${waiting} waiting` : "Sessions", href: "/my-mentorship", current: here === "sessions" },
  { label: "My page", href: "/my-mentorship/profile", current: here === "page" },
  { label: "What I offer", href: "/my-mentorship/session-types", current: here === "offer" },
  { label: "My hours", href: "/my-mentorship/availability", current: here === "hours" },
];
