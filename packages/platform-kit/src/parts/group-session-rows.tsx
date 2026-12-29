import type { ReactNode } from "react";
import Link from "#lib/link";
import { CallLinks, SessionNotes, type SessionNote } from "#lib/session-bits";
import { Badge } from "#parts/badge";
import { SessionState } from "#parts/session-state";

export type GroupSessionRow = {
  id: number;
  title: string;
  /** The page of this session. */
  href: string;
  /** Such as "Thursday, 14 January 2027". */
  day: string;
  /** Such as "19:00 to 20:30". */
  time: string;
  /** Leave it out where the list is of one mentor. */
  mentor?: string;
  topic?: string;
  /** Such as "3 of 20 seats left". */
  seats?: string;
  /** Only once it was called off or took place. */
  state?: "cancelled" | "completed";
  notes?: SessionNote[];
  /** The address of the call, only for who may see it. */
  callHref?: string;
  /** The file for a calendar. */
  calendarHref?: string;
  /** What can be done with it. */
  actions?: ReactNode;
};

export type GroupSessionRowsProps = {
  /** What the list holds. Read out by screen readers. */
  label: string;
  /** The time zone in words, such as "Jakarta (UTC+7)". It is always on screen. */
  zone: string;
  /** Without any this is nothing: the page says what an empty list means. */
  rows: GroupSessionRow[];
  headingLevel?: 2 | 3;
};

/** Sessions of one mentor with many, one row each: when, what about, and how many seats are left. */
export function GroupSessionRows({ label, zone, rows, headingLevel = 3 }: GroupSessionRowsProps) {
  const Title = `h${headingLevel}` as const;
  if (!rows.length) return null;
  return (
    <div className="@container flex min-w-0 flex-col gap-3">
      <p>
        All times are in <span className="font-semibold">{zone}</span>.
      </p>
      <ul aria-label={label} className="min-w-0 divide-y border-y">
        {rows.map(({ id, title, href, day, time, mentor, topic, seats, state, notes = [], callHref, calendarHref, actions }) => (
          <li key={id} className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 py-4 @[48rem]:grid-cols-[13rem_minmax(0,1fr)_auto]">
            <div className="min-w-0">
              <p className="font-semibold">{day}</p>
              <p className="text-muted-foreground tabular-nums">{time}</p>
            </div>
            <div className="flex min-w-0 flex-col gap-2">
              <Title dir="auto" className="min-w-0 text-read leading-snug font-semibold tracking-normal wrap-anywhere">
                <Link href={href} className="rounded-sm underline decoration-outline underline-offset-4 hover:decoration-primary pointer-coarse:inline-block pointer-coarse:py-2.5">
                  {title}
                </Link>
              </Title>
              {(mentor || topic || seats || state) && (
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1.5">
                  {state && <SessionState state={state} />}
                  {mentor && (
                    <span className="min-w-0 wrap-anywhere">
                      With <bdi>{mentor}</bdi>
                    </span>
                  )}
                  {topic && <Badge>{topic}</Badge>}
                  {seats && <span className="text-muted-foreground tabular-nums">{seats}</span>}
                </div>
              )}
              <SessionNotes notes={notes} />
              <CallLinks callHref={callHref} calendarHref={calendarHref} which={`${title}, ${day}, ${time}`} />
            </div>
            {actions && (
              <div role="group" aria-label={title} className="flex min-w-0 flex-wrap items-start gap-2 @[48rem]:max-w-[14rem] @[48rem]:justify-end">
                {actions}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
