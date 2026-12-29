"use client";

import { useRef } from "react";
import { bookingPath } from "@/address";
import type { Side } from "@/booking-state";
import { newSave } from "@/saving";
import type { Booked, BookingChange } from "@/server/booking-states";
import { useChange } from "@/use-change";

export type SessionProps = {
  session: Booked;
  side: Side;
  /** Such as "Thursday, 14 January 2027, 19:00 to 19:30". */
  when: string;
  /** The mentor's usual link to the call. */
  link?: string;
  /** Whether this mentor can confirm now. */
  confirms?: boolean;
  now: Date;
};

/** A change without what tells one try from another. */
type Part<Change> = Change extends unknown ? Omit<Change, "revision" | "save" | "by"> : never;

/** Sends a change of this session. The same one pressed again keeps its id, so an answer that got lost does no harm. */
export function useSessionChange({ id, revision }: Booked) {
  const { send, busy } = useChange();
  const last = useRef<{ what: string; save: string }>(null);
  return {
    busy,
    change: (part: Part<BookingChange>) => {
      const what = JSON.stringify(part);
      if (last.current?.what !== what) last.current = { what, save: newSave() };
      return send("PUT", bookingPath(id), { ...part, revision, save: last.current.save, by: "hand" });
    },
  };
}
