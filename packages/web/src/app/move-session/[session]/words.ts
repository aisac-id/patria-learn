/** What the page to move a session says: what happens with it, and why it wasn't moved. */
import type { Side } from "../../../booking-state";
import type { Changed } from "../../../change";
import { limits } from "../../../limits";

/** Where someone finds their sessions. */
export const listOf = (by: Side) => (by === "mentor" ? { href: "/my-mentorship", name: "My mentorship" } : { href: "/my-sessions", name: "My sessions" });

/** What moving it means for the two. `confirmed`: they agreed on the time it has. */
export const whatHappens = ({ other, confirmed }: { other: string; confirmed: boolean }) =>
  `Pick another time. ${confirmed ? `It then isn't confirmed any more, until ${other} says yes to the new time.` : `${other} then says yes or no to the new time.`} The time it has now is free for others at once.`;

/** How often it can still be moved, once it matters. */
export const movesLeft = (left: number) => (left === 1 ? "This is the last time this session can be moved." : undefined);

/** Why it can't be moved, when there is nothing to pick. */
export function cantMove({ closed, left, mentor, by }: { closed: boolean; left: number; mentor: string; by: Side }) {
  if (closed) return by === "mentor" ? "Your page isn't there for others now, so no new time can be agreed on. You can still cancel the session." : `${mentor} can't agree on a new time now. You can still cancel the session.`;
  if (left <= 0) return `It was moved ${limits.sessionMoves} times already. Cancel it and ask for another session if the time doesn't suit you.`;
  return "It is over, was called off, or its time has come.";
}

type Why = Extract<Changed<object>, { ok: false }>["why"];
/** Why nothing was moved. */
export function moveNo(why: Why) {
  switch (why) {
    case "slot-taken":
      return "Not moved. That time isn't free any more. Pick another one.";
    case "changed":
      return "Not moved. This session changed meanwhile. The page shows how it is now.";
    case "closed":
      return "Not moved. No new time can be agreed on with this mentor now.";
    case "gone":
      return "Not moved. This session isn't there any more.";
    case "invalid":
      return "Not moved. Look at the time and the link.";
    case "offline":
      return "The site didn't answer. Check your connection, then press the button again.";
    case "signed-out":
      return "Not moved. You're signed out. Sign in again in a new tab, then come back here.";
    case "other-site":
      return "Not moved. This page was opened at another address than the site's own.";
    default:
      return "Not moved. Something went wrong. Try again.";
  }
}
