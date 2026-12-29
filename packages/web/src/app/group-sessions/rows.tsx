"use client";

import { GroupSessionRows } from "@patria/platform-kit/parts/group-session-rows";
import type { ReactNode } from "react";
import { groupSessionApi } from "@/address";
import type { GroupSession } from "@/server/group-sessions";
import { zoneName } from "@/time-zone";
import { useZone } from "@/use-zone";
import { isAhead, rowOf } from "./words";

type Props = {
  label: string;
  sessions: (GroupSession & { /** Who has a seat, for the mentor. */ names?: string[] })[];
  /** The time zone until the page's script knows that of the browser. */
  zone: string;
  /** When the server made the page, so the browser draws the same one. */
  now: Date;
  /** Leaves out who the mentor is, where the list is of one. */
  oneMentor?: boolean;
  /** For who has a seat: the file for a calendar. */
  seated?: boolean;
  /** Buttons, by the number of the session. */
  actions?: Record<number, ReactNode>;
  headingLevel?: 2 | 3;
};

/** A list of sessions for many, in the time zone of whoever looks. */
export function Rows({ label, sessions, zone: before, now, oneMentor, seated, actions = {}, headingLevel }: Props) {
  const zone = useZone(before);
  return (
    <GroupSessionRows
      label={label}
      zone={zoneName(zone, now)}
      headingLevel={headingLevel}
      rows={sessions.map((session) => {
        const { mentor, notes = [], ...row } = rowOf(session, zone, now);
        return {
          ...row,
          mentor: oneMentor ? undefined : mentor,
          notes: [...notes, ...(session.names?.length ? [{ label: session.names.length === 1 ? "Has a seat" : `${session.names.length} people have a seat`, text: session.names.join(", ") }] : [])],
          calendarHref: seated && isAhead(session, now) ? `${groupSessionApi(session.id)}/calendar.ics` : undefined,
          actions: actions[session.id],
        };
      })}
    />
  );
}
