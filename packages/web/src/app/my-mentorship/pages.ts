/** The links between a mentor's own pages. */
export const mentorPages = (here: "page" | "hours") => [
  { label: "My page", href: "/my-mentorship/profile", current: here === "page" },
  { label: "My hours", href: "/my-mentorship/availability", current: here === "hours" },
];
