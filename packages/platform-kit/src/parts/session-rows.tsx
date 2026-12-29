import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import Link from "#lib/link";
import { CallLinks, SessionNotes, type SessionNote } from "#lib/session-bits";
import { Avatar } from "#parts/avatar";
import { SessionState, type SessionStateKind } from "#parts/session-state";

export type { SessionStateKind };

export type AboutPerson = {
  /** What they do now, such as "CS student". */
  role?: string;
  /** What they want to reach. Its line breaks stay. */
  goals?: string;
  /** Pages of theirs on other sites. */
  links?: { label: string; href: string }[];
};

export type SessionRow = {
  id: string | number;
  state: SessionStateKind;
  /** The other person: the mentor in a student's list, the student in a mentor's. */
  person: { name: string; href?: string };
  /** What they say about themselves. It is folded, and only there when they said something. */
  about?: AboutPerson;
  /** Such as "Thursday, 14 January 2027". */
  day: string;
  /** Such as "19:00 to 19:30". */
  time: string;
  /** What the mentor offers that it is, such as "Code review". */
  kind?: string;
  /** What the student wants to talk about. */
  purpose?: string;
  /** What else was written, and by whom: "Note from Rina", "Why it was cancelled". */
  notes?: SessionNote[];
  /** The address of the call, only for who may see it. */
  callHref?: string;
  /** The file for a calendar. */
  calendarHref?: string;
  /** What can be done with it: buttons that ask first, such as a ConfirmDialog. */
  actions?: ReactNode;
};

export type SessionRowsProps = {
  /** What the list holds. Read out by screen readers. */
  label: string;
  /** The time zone in words, such as "Jakarta (UTC+7)". It is always on screen. */
  zone: string;
  /** Without any this is nothing: the page says what an empty list means. */
  rows: SessionRow[];
  headingLevel?: 2 | 3;
};

/** Booked sessions, one row each: when, with whom, what became of it, what it is about, and what can be done. Below each other with little room. */
export function SessionRows({ label, zone, rows, headingLevel = 3 }: SessionRowsProps) {
  const Name = `h${headingLevel}` as const;
  if (!rows.length) return null;
  return (
    <div className="@container flex min-w-0 flex-col gap-3">
      <p>
        All times are in <span className="font-semibold">{zone}</span>.
      </p>
      <ul aria-label={label} className="min-w-0 divide-y border-y">
        {rows.map(({ id, state, person, about, day, time, kind, purpose, notes = [], callHref, calendarHref, actions }) => {
          // Buttons of several rows have the same words. These tell them apart for a screen reader.
          const which = `${person.name}, ${day}, ${time}`;
          return (
            <li key={id} className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 py-4 @[48rem]:grid-cols-[13rem_minmax(0,1fr)_auto]">
              <div className="min-w-0">
                <p className="font-semibold">{day}</p>
                <p className="text-muted-foreground tabular-nums">{time}</p>
              </div>
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                  <div className="flex max-w-full min-w-0 items-center gap-2">
                    <Avatar name={person.name} size="sm" decorative />
                    <Name className="min-w-0 text-read leading-snug font-semibold tracking-normal wrap-anywhere">
                      {person.href ? (
                        <Link href={person.href} className="rounded-sm underline decoration-outline underline-offset-4 hover:decoration-primary pointer-coarse:inline-block pointer-coarse:py-2.5">
                          {person.name}
                        </Link>
                      ) : (
                        person.name
                      )}
                    </Name>
                  </div>
                  <SessionState state={state} />
                </div>
                {kind && <p className="font-semibold wrap-anywhere">{kind}</p>}
                {purpose && <p className="whitespace-pre-line wrap-anywhere">{purpose}</p>}
                {about && <About name={person.name} {...about} />}
                <SessionNotes notes={notes} />
                <CallLinks callHref={callHref} calendarHref={calendarHref} which={which} />
              </div>
              {actions && (
                <div role="group" aria-label={which} className="flex min-w-0 flex-wrap items-start gap-2 @[48rem]:max-w-[14rem] @[48rem]:justify-end">
                  {actions}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Works before the page's script does. */
function About({ name, role, goals, links = [] }: AboutPerson & { name: string }) {
  if (!role && !goals && !links.length) return null;
  return (
    <details className="group/about min-w-0">
      <summary className="inline-flex max-w-full cursor-pointer list-none items-center gap-1 rounded-sm text-ui font-semibold underline decoration-outline underline-offset-4 hover:decoration-primary pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 wrap-anywhere">
          About <bdi>{name}</bdi>
        </span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/about:rotate-180" />
      </summary>
      <div className="mt-2 flex min-w-0 flex-col gap-2 border-l-2 pl-3">
        {role && (
          <p dir="auto" className="wrap-anywhere">
            {role}
          </p>
        )}
        {goals && (
          <div className="min-w-0">
            <p className="text-meta font-semibold text-muted-foreground">What they want to reach</p>
            <p dir="auto" className="whitespace-pre-line wrap-anywhere">
              {goals}
            </p>
          </div>
        )}
        {links.length > 0 && (
          <ul aria-label={`Pages of ${name}`} className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
            {links.map(({ label, href }) => (
              <li key={label} className="min-w-0">
                {/* Another site, which isn't told where its visitor came from. Who wrote the link isn't the site. */}
                <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className="rounded-sm wrap-anywhere underline underline-offset-[3px] pointer-coarse:inline-block pointer-coarse:py-2.5">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
