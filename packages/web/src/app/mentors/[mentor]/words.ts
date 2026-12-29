/** What the form to ask for a session says about a field, and about a "no". */
import type { Changed } from "../../../change";
import { limits } from "../../../limits";
import { cleanText } from "../../../text";

export type Why = Extract<Changed<object>, { ok: false }>["why"];

export const noTime = "Pick a time first.";
export const noPurpose = "Say what you would like to talk about.";
export const noType = "Pick what you would like first.";
/** What still has to change. The server checks the same again. `picks`: this mentor has something to pick from. */
export const missing = ({ picks, type, slot, purpose }: { picks: boolean; type: unknown; slot: string | null; purpose: string }) => ({ ...(picks && !type && { type: noType }), ...(!slot && { slot: noTime }), ...(!cleanText(purpose) && { purpose: noPurpose }) });

export const tooMany = `You have ${limits.bookingsAhead} sessions ahead, which is the most one member can have. You can ask for another when one of them is over or cancelled.`;

/** Without a reproach: things come up, and a mentor can be mistaken. `from`: when they can ask again. */
export const paused = (from: string) =>
  `You can ask for a session again from ${from}. ${limits.missedSessions} or more of your sessions in the last ${limits.missedWithinDays} days were marked as missed. That happens, and this short break keeps the times of mentors free for others. The sessions you have stay as they are.`;

/** What the sessions with this mentor wait for, if anything. */
export function waitingFor(mentor: string, sessions: { confirmed: boolean; asksYou: boolean }[]) {
  if (sessions.some(({ asksYou }) => asksYou)) return `${mentor} moved a session. Say on “All my sessions” whether the new time suits you.`;
  return sessions.some(({ confirmed }) => !confirmed) ? `${mentor} confirms or declines what is pending. The answer shows here.` : undefined;
}

/** Why nothing was sent. What was typed is still there. */
export function bookingNo(why: Why, mentor: string) {
  switch (why) {
    case "slot-taken":
      return `Not sent. ${mentor} can't at that time any more. Pick another one.`;
    case "type-gone":
      return `Not sent. ${mentor} doesn't offer that any more. Pick something else.`;
    case "own-session":
      return "Not sent. You have another session at that time. Pick another one.";
    case "too-many":
      return `Not sent. ${tooMany}`;
    case "paused":
      return "Not sent. You can't ask for new sessions for a few days, because some were marked as missed. Reload the page to see until when.";
    case "closed":
      return `Not sent. ${mentor} doesn't take new sessions any more.`;
    case "gone":
      return "Not sent. This mentor isn't here any more.";
    case "self-booking":
      return "Not sent. This is your own page.";
    case "invalid":
      return "Not sent. Say what you would like to talk about, and pick a course from the list. Maybe it was unpublished: reload the page to see.";
    case "offline":
      return "The site didn't answer. Check your connection, then press the button again. The same request is never sent twice.";
    case "signed-out":
      return "Not sent. You're signed out. Sign in again in a new tab, then come back here.";
    case "other-site":
      return "Not sent. This page was opened at another address than the site's own.";
    case "blocked":
      return "Not sent. Something between you and the site refused it, maybe because of what the text says. Change it a little and try again.";
    default:
      return "Not sent. Something went wrong. Try again.";
  }
}
