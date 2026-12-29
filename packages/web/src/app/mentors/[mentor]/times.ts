/** The free times of a mentor as a page shows them: in days and hours, as the clocks of a time zone show them. */
import { dateSaid, type SlotDay } from "@patria/platform-kit/parts/slot-picker";
import { clockAt, dateAt } from "../../../time-zone";

/** `starts`: moments, in order. Each is `minutes` long. A session belongs to the day it starts on. */
export function daysOf(starts: number[], minutes: number, zone: string): SlotDay[] {
  const days: SlotDay[] = [];
  for (const start of starts) {
    const date = dateAt(zone, start);
    if (days.at(-1)?.date !== date) days.push({ date, slots: [] });
    days.at(-1)!.slots.push({ value: String(start), from: clockAt(zone, start), to: clockAt(zone, start + minutes * 60_000) });
  }
  return days;
}

/** "Thursday, 14 January 2027" and "19:00 to 19:30" */
export const sessionTime = (startsAt: number, endsAt: number, zone: string) => ({ day: dateSaid(dateAt(zone, startsAt)), time: `${clockAt(zone, startsAt)} to ${clockAt(zone, endsAt)}` });

/** "Thursday, 14 January 2027, at 19:00" */
export const momentSaid = (moment: number, zone: string) => `${dateSaid(dateAt(zone, moment))}, at ${clockAt(zone, moment)}`;
