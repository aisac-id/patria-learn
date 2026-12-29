import type { ReactNode } from "react";
import Link from "#lib/link";
import { Avatar } from "#parts/avatar";
import { Badge } from "#parts/badge";

export type ReviewRow = {
  id: number;
  /** Who wrote it. */
  name: string;
  /** Such as "3 weeks ago". */
  when: string;
  /** What they said with one click, such as "Clear explanation". */
  tags?: string[];
  /** What they wrote, with its own lines. */
  text?: string;
  /** Whom it is about, where the list has several. */
  about?: { name: string; href?: string };
  /** Only admins and its two people still see it. */
  hidden?: boolean;
  /** Small buttons. */
  actions?: ReactNode;
};

export type ReviewRowsProps = {
  /** What the list holds. Read out by screen readers. */
  label: string;
  /** Without any this is nothing. */
  rows: ReviewRow[];
  headingLevel?: 2 | 3;
};

/** What students say about sessions with a mentor: who, when, and their words. */
export function ReviewRows({ label, rows, headingLevel = 3 }: ReviewRowsProps) {
  const Name = `h${headingLevel}` as const;
  if (!rows.length) return null;
  return (
    <ul aria-label={label} className="min-w-0 divide-y border-y">
      {rows.map(({ id, name, when, tags = [], text, about, hidden, actions }) => (
        <li key={id} className="flex min-w-0 flex-col gap-3 py-5">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex max-w-full min-w-0 items-center gap-3">
              <Avatar name={name} decorative />
              <div className="min-w-0">
                <Name dir="auto" className="text-read leading-snug font-semibold tracking-normal wrap-anywhere">
                  {name}
                </Name>
                <p className="text-meta text-muted-foreground wrap-anywhere">
                  {about && (
                    <>
                      {"About "}
                      {about.href ? (
                        <Link href={about.href} className="rounded-sm underline underline-offset-[3px] hover:text-foreground">
                          <bdi>{about.name}</bdi>
                        </Link>
                      ) : (
                        <bdi>{about.name}</bdi>
                      )}
                      {" · "}
                    </>
                  )}
                  {when}
                </p>
              </div>
              {hidden && <Badge tone="danger">Hidden</Badge>}
            </div>
            {actions && (
              <div role="group" aria-label={`${name}, ${when}`} className="flex flex-wrap gap-2">
                {actions}
              </div>
            )}
          </div>
          {text && (
            <p dir="auto" className="max-w-[62ch] whitespace-pre-line wrap-anywhere">
              {text}
            </p>
          )}
          {tags.length > 0 && (
            <ul aria-label={`What ${name} liked`} className="flex min-w-0 flex-wrap gap-1.5">
              {tags.map((tag) => (
                <li key={tag} className="flex min-w-0">
                  <Badge>{tag}</Badge>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
