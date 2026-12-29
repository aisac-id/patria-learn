import type { ReactNode } from "react";
import { Icon } from "#lib/icons";
import Link from "#lib/link";
import { cn } from "#lib/utils";

export type SetupStep = {
  label: string;
  /** What it is for, in one line. */
  hint?: string;
  done: boolean;
  /** It doesn't count, and says so. */
  optional?: boolean;
  /** Where it is done. A step that is done leads nowhere. */
  href: string;
};

export type SetupChecklistProps = {
  title: string;
  description?: string;
  steps: SetupStep[];
  /** A quiet button that puts the list away. */
  dismiss?: ReactNode;
};

/** The few things to do before something works, and which of them are done. For a start: once all is done, the page leaves it out. */
export function SetupChecklist({ title, description, steps, dismiss }: SetupChecklistProps) {
  const needed = steps.filter(({ optional }) => !optional);
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-leaf bg-muted px-5 py-4">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 max-w-[62ch]">
          <h2 className="text-card-title font-extrabold">{title}</h2>
          {description && <p className="mt-1 text-ui text-muted-foreground">{description}</p>}
        </div>
        <p className="text-ui font-semibold whitespace-nowrap">
          {needed.filter(({ done }) => done).length} of {needed.length} steps done
        </p>
      </div>
      <ol className="flex min-w-0 flex-col divide-y rounded-lg border bg-card text-card-foreground">
        {steps.map(({ label, hint, done, optional, href }) => (
          <li key={label} className="flex min-w-0 items-start gap-3 px-4 py-3">
            <span aria-hidden="true" className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border", done ? "border-primary bg-primary text-primary-foreground [&_svg]:size-3.5" : "border-outline")}>
              {done && <Icon name="check" />}
            </span>
            <div className="min-w-0 grow">
              {done ? (
                <p className="text-ui font-semibold wrap-anywhere">{label}</p>
              ) : (
                <Link href={href} className="inline-block rounded-sm text-ui font-semibold wrap-anywhere underline decoration-outline underline-offset-4 hover:decoration-primary hover:decoration-2 pointer-coarse:py-2">
                  {label}
                </Link>
              )}
              {hint && !done && <p className="text-meta text-muted-foreground">{hint}</p>}
            </div>
            <span className={cn("shrink-0 text-meta whitespace-nowrap", done ? "font-semibold" : "text-muted-foreground")}>{done ? "Done" : optional ? "If you want" : "To do"}</span>
          </li>
        ))}
      </ol>
      {dismiss && <div className="flex min-w-0 flex-wrap">{dismiss}</div>}
    </section>
  );
}
