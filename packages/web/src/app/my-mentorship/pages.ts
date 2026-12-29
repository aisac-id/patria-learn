/** The links between a mentor's own pages. The number says that students wait for an answer. */
export const mentorPages = (here: "sessions" | "page" | "hours", waiting: number) => [
  { label: waiting ? `Sessions, ${waiting} waiting` : "Sessions", href: "/my-mentorship", current: here === "sessions" },
  { label: "My page", href: "/my-mentorship/profile", current: here === "page" },
  { label: "My hours", href: "/my-mentorship/availability", current: here === "hours" },
];
