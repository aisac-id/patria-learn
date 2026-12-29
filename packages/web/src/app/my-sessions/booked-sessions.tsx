"use client";

import { SessionRows } from "@patria/platform-kit/parts/session-rows";
import type { Side } from "@/booking-state";
import type { Booked } from "@/server/booking-states";
import { zoneName } from "@/time-zone";
import { useZone } from "@/use-zone";
import { SessionActions } from "./session-actions";
import { rowOf } from "./words";

type Props = {
  label: string;
  sessions: Booked[];
  side: Side;
  /** The time zone until the page's script knows that of the browser. */
  zone: string;
  /** When the server made the page, so the browser draws the same one. */
  now: Date;
  link?: string;
  confirms?: boolean;
};

/** A list of booked sessions with their buttons, in the time zone of whoever looks. */
export function BookedSessions({ label, sessions, side, zone: before, now, link, confirms }: Props) {
  const zone = useZone(before);
  return (
    <SessionRows
      label={label}
      zone={zoneName(zone, now)}
      rows={sessions.map((session) => {
        const row = rowOf(session, side, zone, now);
        // A new state is a new set of buttons, so nothing of an old dialog stays.
        return { ...row, actions: <SessionActions key={session.revision} session={session} side={side} when={`${row.day}, ${row.time}`} link={link} confirms={confirms} now={now} /> };
      })}
    />
  );
}
