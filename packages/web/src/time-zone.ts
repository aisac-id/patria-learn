/** Time zones. We store the IANA name, such as "Asia/Jakarta", and a page shows the city and how far it is from UTC. */

/** The name as the time zone database writes it, or undefined when there is no such zone. "+07:00" is an offset and no zone. */
export function knownZone(name: string) {
  if (!/^[a-z]/i.test(name)) return undefined;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: name }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** "Jakarta (UTC+7)". The clocks may change there, so it is what holds at `now`. */
export function zoneName(zone: string, now = new Date()) {
  const offset = new Intl.DateTimeFormat("en", { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts(now).find(({ type }) => type === "timeZoneName")!.value.replace("GMT", "UTC");
  const city = zone.split("/").at(-1)!.replaceAll("_", " ");
  return city === "UTC" ? city : `${city} (${offset})`;
}

/** Every zone to pick from, by the name of its city, and `own` when it isn't one of those. */
export function zoneChoices(own?: string, now = new Date()) {
  const zones = new Set(["UTC", ...Intl.supportedValuesOf("timeZone").filter((zone) => !zone.startsWith("Etc/")), ...(own ? [own] : [])]);
  return [...zones].map((zone) => ({ value: zone, label: zoneName(zone, now) })).sort((a, b) => a.label.localeCompare(b.label, "en"));
}

const minute = 60_000;
const day = 24 * 60 * minute;
/** Making one takes far longer than asking it. */
const clocks = new Map<string, Intl.DateTimeFormat>();

/** How many minutes the clocks of a zone are ahead of UTC at a moment. */
export function offsetAt(zone: string, moment: number) {
  let clock = clocks.get(zone);
  if (!clock) clocks.set(zone, (clock = new Intl.DateTimeFormat("en", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })));
  const shown = Object.fromEntries(clock.formatToParts(moment).map(({ type, value }) => [type, Number(value)]));
  return Math.round((Date.UTC(shown.year!, shown.month! - 1, shown.day, shown.hour, shown.minute) - Math.floor(moment / minute) * minute) / minute);
}

/** What the clocks there show at a moment, such as "19:00". */
export const clockAt = (zone: string, moment: number) => new Date(moment + offsetAt(zone, moment) * minute).toISOString().slice(11, 16);

/** The date there at a moment, such as "2027-01-14". */
export const dateAt = (zone: string, moment: number) => new Date(moment + offsetAt(zone, moment) * minute).toISOString().slice(0, 10);

/**
 * When the clocks there show a time on a date, in minutes after midnight. Undefined when they skip it, because they go
 * forward then. When it comes twice, because they go back, it is the first.
 */
export function momentOf(zone: string, date: string, minutes: number) {
  const shown = Date.parse(date) + minutes * minute;
  // The clocks change at most once within these two days, so it is one of the two.
  const [before, after] = [offsetAt(zone, shown - day), offsetAt(zone, shown + day)];
  return [Math.max(before, after), Math.min(before, after)].map((offset) => shown - offset * minute).find((moment) => shown - moment === offsetAt(zone, moment) * minute);
}
