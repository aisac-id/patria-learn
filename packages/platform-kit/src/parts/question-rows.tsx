import type { ReactNode } from "react";
import Link from "#lib/link";
import { Avatar } from "#parts/avatar";
import { Badge } from "#parts/badge";

export type QuestionRow = {
  id: number;
  /** Who asked. */
  name: string;
  /** Such as "3 days ago". */
  when: string;
  text: string;
  /** The lesson it is under, where the list has several. */
  about?: { title: string; href: string };
  answer?: { name: string; when: string; text: string };
  /** Only some people see it: nobody answered yet, or it was hidden. */
  state?: "waiting" | "hidden";
  /** Small buttons. */
  actions?: ReactNode;
};

export type QuestionRowsProps = {
  /** What the list holds. Read out by screen readers. */
  label: string;
  /** Without any this is nothing. */
  rows: QuestionRow[];
  headingLevel?: 2 | 3;
};

const states = { waiting: "Waiting for an answer", hidden: "Hidden" };

function Said({ who, when, text }: { who: ReactNode; when: string; text: string }) {
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        {who}
        <span className="text-meta text-muted-foreground">{when}</span>
      </div>
      <p dir="auto" className="mt-1 max-w-[62ch] whitespace-pre-line wrap-anywhere">
        {text}
      </p>
    </>
  );
}

/** Questions, each with the one answer it got. */
export function QuestionRows({ label, rows, headingLevel = 3 }: QuestionRowsProps) {
  const Name = `h${headingLevel}` as const;
  if (!rows.length) return null;
  return (
    <ul aria-label={label} className="min-w-0 divide-y border-y">
      {rows.map(({ id, name, when, text, about, answer, state, actions }) => (
        <li key={id} className="flex min-w-0 flex-col gap-4 py-5">
          <div className="flex min-w-0 gap-3">
            <Avatar name={name} decorative />
            <div className="min-w-0 flex-1">
              <Said
                who={
                  <Name dir="auto" className="text-read leading-snug font-semibold tracking-normal wrap-anywhere">
                    {name}
                  </Name>
                }
                when={when}
                text={text}
              />
              {about && (
                <p className="mt-1 text-meta text-muted-foreground wrap-anywhere">
                  {"Under "}
                  <Link href={about.href} className="rounded-sm underline underline-offset-[3px] hover:text-foreground">
                    <bdi>{about.title}</bdi>
                  </Link>
                </p>
              )}
            </div>
          </div>
          {answer && (
            <div className="ms-6 min-w-0 rounded-lg bg-muted p-4 sm:ms-[3.125rem]">
              <Said
                who={
                  <p className="font-semibold wrap-anywhere">
                    <bdi>{answer.name}</bdi> answered
                  </p>
                }
                when={answer.when}
                text={answer.text}
              />
            </div>
          )}
          {(state || actions) && (
            <div className="flex min-w-0 flex-wrap items-center gap-3 sm:ms-[3.125rem]">
              {state && <Badge tone={state === "hidden" ? "danger" : "secondary"}>{states[state]}</Badge>}
              {actions && (
                <div role="group" aria-label={`Question of ${name}, ${when}`} className="flex flex-wrap gap-2">
                  {actions}
                </div>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
