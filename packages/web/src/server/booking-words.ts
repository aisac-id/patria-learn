/** What the mails about a session say. The commands of the server use them too, so nothing of Next may be in here. */
import { siteName } from "../site";
import { clockAt, zoneName } from "../time-zone";

export type Told = "asked" | "confirmed" | "declined" | "cancelled" | "moved" | "soon";

type Session = { startsAt: Date; endsAt: Date; timeZone: string; link: string };
/** The words of one mail. `by` did it, and `to` reads it. For "soon" nobody did anything: `by` is whom they meet. */
export function wordsFor(what: Told, { by, to, toMentor, session, site }: { by: string; to: string; toMentor: boolean; session: Session; site: string }) {
  const { startsAt, endsAt, timeZone, link } = session;
  const day = dayOf(startsAt, timeZone);
  const page = `${site}${toMentor ? "/my-mentorship" : "/my-sessions"}`;
  const { subject, next } = {
    asked: { subject: `${by} asks you for a session on ${day}`, next: `Read what it is about, and confirm or decline it:\n${page}\n\nThe time is held until you answer, or until it starts.` },
    confirmed: { subject: `${by} confirmed your session on ${day}`, next: `The call:\n${link}\n\nAdd it to your calendar, or cancel it:\n${page}` },
    declined: { subject: `${by} declined your session on ${day}`, next: `Look whether they left a note:\n${page}` },
    moved: { subject: `${by} moved your session to ${day}`, next: `Say whether that suits you:\n${page}\n\nThe time is held until you answer, or until it starts. The one before is free for others.` },
    soon: { subject: `Your session with ${by} is on ${day} at ${clockAt(timeZone, +startsAt)}`, next: `The call:\n${link}\n\nIf you can't come, move or cancel it now:\n${page}` },
    cancelled: { subject: `${by} cancelled the session on ${day}`, next: `Read why:\n${page}` },
  }[what];
  return letter({ to, subject, session, next });
}

type GroupTold = "seat" | "changed" | "off";
/** The words of a mail about a session for many, to someone who has a seat. `page`: where they read about it. */
export function groupWordsFor(what: GroupTold, { by, to, title, session, page }: { by: string; to: string; title: string; session: Session; page: string }) {
  const day = dayOf(session.startsAt, session.timeZone);
  const { subject, next } = {
    seat: { subject: `You have a seat in “${title}” on ${day}`, next: `${by} gives it. The call:\n${session.link}\n\nAdd it to your calendar, or give your seat up for someone else:\n${page}` },
    changed: { subject: `${by} changed “${title}”: it is on ${day}`, next: `You still have your seat. The call:\n${session.link}\n\nIf you can't come then, give your seat up for someone else:\n${page}` },
    off: { subject: `${by} called off “${title}” on ${day}`, next: `Read why:\n${page}` },
  }[what];
  return letter({ to, subject, session, next });
}

/** The words of the mail to someone who wanted to hear once a mentor has free times. */
export const openingWordsFor = ({ mentor, to, page }: { mentor: string; to: string; page: string }) => ({
  subject: `${mentor} has free times for a session`,
  text: `Hello ${to},\n\n${mentor} has free times for a session. Pick one here:\n${page}\n\nOthers may be faster. If nothing is left, you can press “Tell me when there are free times” there again.\n\n--\n${siteName} sent this once, because you asked for it there. Answers to this mail aren't read.\n`,
});

const dayOf = (moment: Date, timeZone: string) => {
  const said = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(moment);
  return `${said({ weekday: "long" })}, ${said({ day: "numeric", month: "long", year: "numeric" })}`;
};

function letter({ to, subject, session: { startsAt, endsAt, timeZone }, next }: { to: string; subject: string; session: Session; next: string }) {
  const when = `${dayOf(startsAt, timeZone)}\n${clockAt(timeZone, +startsAt)} to ${clockAt(timeZone, +endsAt)}, as the clocks in ${zoneName(timeZone, startsAt)} show it`;
  return { subject, text: `Hello ${to},\n\n${subject}.\n\n${when}\n\n${next}\n\n--\n${siteName} sent this because of a session you have there. Answers to this mail aren't read.\n` };
}
