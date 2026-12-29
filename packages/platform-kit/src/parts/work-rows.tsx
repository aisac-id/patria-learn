import type { ReactNode } from "react";
import Link from "#lib/link";
import { NewTabLink } from "#lib/new-tab-link";
import { StateMark } from "#lib/state-mark";

export type WorkState = "waiting" | "reviewed" | "needs-changes";
export type WorkRow = {
  id: number;
  /** The assignment, or who handed it in. */
  title: string;
  /** What it belongs to, such as a course. */
  about?: { title: string; href?: string };
  state: WorkState;
  /** Such as "Handed in 3 days ago". */
  when: string;
  /** Where the work is, on another site. `label` is the address, shorter to read. */
  link: { href: string; label: string };
  /** What its student says about it. Plain text whose line breaks stay. */
  notes?: { label: string; text: string };
  /** What its mentor says about it. */
  feedback?: { label: string; when: string; text: string };
  /** Small buttons. */
  actions?: ReactNode;
};

export type WorkRowsProps = {
  /** What the list holds. Read out by screen readers. */
  label: string;
  /** Without any this is nothing. */
  rows: WorkRow[];
  headingLevel?: 2 | 3;
};

const states: Record<WorkState, { word: string; mark: string }> = {
  waiting: { word: "Waiting for feedback", mark: "border-2 border-input" },
  reviewed: { word: "Done", mark: "bg-primary" },
  "needs-changes": { word: "Not done yet", mark: "bg-brand-sky" },
};

/** What students handed in, each with its state and what the mentor said about it. */
export function WorkRows({ label, rows, headingLevel = 3 }: WorkRowsProps) {
  const Title = `h${headingLevel}` as const;
  if (!rows.length) return null;
  return (
    <ul aria-label={label} className="min-w-0 divide-y border-y">
      {rows.map(({ id, title, about, state, when, link, notes, feedback, actions }) => (
        <li key={id} className="flex min-w-0 flex-col items-start gap-3 py-5">
          <div className="flex max-w-full min-w-0 flex-col items-start gap-1">
            <Title dir="auto" className="max-w-full text-read leading-snug font-semibold tracking-normal wrap-anywhere">
              {title}
            </Title>
            {about && (
              <p className="max-w-full text-meta text-muted-foreground wrap-anywhere">
                {about.href ? (
                  <Link href={about.href} className="rounded-sm underline underline-offset-[3px] hover:text-foreground">
                    <bdi>{about.title}</bdi>
                  </Link>
                ) : (
                  <bdi>{about.title}</bdi>
                )}
              </p>
            )}
            <p className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1">
              <StateMark mark={states[state].mark}>{states[state].word}</StateMark>
              <span className="text-meta text-muted-foreground">{when}</span>
            </p>
          </div>
          <p className="max-w-full wrap-anywhere">
            <NewTabLink {...link} />
          </p>
          {notes && (
            <div className="max-w-[62ch] min-w-0">
              <p className="text-meta text-muted-foreground wrap-anywhere">{notes.label}</p>
              <p dir="auto" className="whitespace-pre-line wrap-anywhere">
                {notes.text}
              </p>
            </div>
          )}
          {feedback && (
            <div className="min-w-0 max-w-full self-stretch rounded-lg bg-muted p-4">
              <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <bdi className="font-semibold wrap-anywhere">{feedback.label}</bdi>
                <span className="text-meta text-muted-foreground">{feedback.when}</span>
              </p>
              <p dir="auto" className="mt-1 max-w-[62ch] whitespace-pre-line wrap-anywhere">
                {feedback.text}
              </p>
            </div>
          )}
          {actions && (
            <div role="group" aria-label={`${title}, ${when}`} className="flex flex-wrap gap-2">
              {actions}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
