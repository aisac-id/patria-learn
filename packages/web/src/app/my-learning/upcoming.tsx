"use client";

import { SessionRows, type SessionRow } from "@patria/platform-kit/parts/session-rows";
import { groupSessionApi, groupSessionPath, mentorPath } from "@/address";
import type { Upcoming } from "@/server/learning-hub";
import { zoneName } from "@/time-zone";
import { useZone } from "@/use-zone";
import { sessionTime } from "../mentors/[mentor]/times";
import { rowOf } from "../my-sessions/words";

/** The next sessions, booked ones and those for many together, in the time zone of whoever looks. What can be done with one is on `/my-sessions`. */
export function UpcomingSessions({ sessions, now }: { sessions: Upcoming[]; /** When the server made the page, so the browser draws the same one. */ now: Date }) {
  const zone = useZone("UTC");
  const row = (each: Upcoming): SessionRow => {
    if (!each.group) return rowOf(each.session, "student", zone, now);
    const { session, link } = each;
    return {
      id: `group-${session.id}`,
      state: "confirmed",
      person: { name: session.mentor.name, href: session.shown ? mentorPath(session.mentor.id) : undefined },
      ...sessionTime(+session.startsAt, +session.endsAt, zone),
      notes: [{ label: "Group session", text: session.title, href: groupSessionPath(session) }],
      callHref: link || undefined,
      calendarHref: `${groupSessionApi(session.id)}/calendar.ics`,
    };
  };
  return <SessionRows label="Upcoming sessions" zone={zoneName(zone, now)} rows={sessions.map(row)} />;
}
