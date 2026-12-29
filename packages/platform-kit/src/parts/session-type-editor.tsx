"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { buttonClasses } from "#lib/button-classes";
import { Button, IconButton } from "#parts/button";
import { CheckGroup } from "#parts/check-group";
import { Field } from "#parts/field";
import { Input } from "#parts/input";
import { Select } from "#parts/select";
import { Textarea } from "#parts/textarea";

export type SessionType = {
  /** Its own for as long as it is on screen. */
  key: string;
  title: string;
  description: string;
  minutes: number;
  /** What a student should write or bring. */
  intake: string;
  /** Whether students can pick it. */
  active: boolean;
};

export type SessionTypeEditorProps<Type extends SessionType> = {
  value: Type[];
  onChange: (value: Type[]) => void;
  /** A new one, open and empty, under a key of its own. */
  create: () => Type;
  /** How long one can be, in minutes. */
  lengths: readonly number[];
  /** How many there can be, and how many letters fit. */
  most: number;
  letters: { title: number; description: number; intake: number };
  /** Say what is missing. From the first try to save on. */
  tried?: boolean;
};

/** Whether the editor has something to say about any of them. They can't be saved then. */
export const hasNameless = (types: SessionType[]) => types.some(({ title }) => !title.trim());

/** What a mentor offers, in the order in which students see it. One line each, and the fields of the one that is open. */
export function SessionTypeEditor<Type extends SessionType>({ value, onChange, create, lengths, most, letters, tried }: SessionTypeEditorProps<Type>) {
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const [open, setOpen] = useState<string>();
  /** Where the focus goes once the change is drawn. */
  const next = useRef<string>(undefined);
  useLayoutEffect(() => {
    if (next.current === undefined) return;
    root.current?.querySelector<HTMLElement>(next.current)?.focus();
    next.current = undefined;
  }, [value, open]);
  const row = (key: string) => `[data-type="${CSS.escape(key)}"]`;
  const set = (type: Type, part: Partial<SessionType>) => onChange(value.map((one) => (one === type ? { ...one, ...part } : one)));
  function move(at: number, by: 1 | -1) {
    const moved = [...value];
    [moved[at], moved[at + by]] = [moved[at + by]!, moved[at]!];
    // At an end the pressed button goes off, and would take the focus with it.
    const atEnd = by === 1 ? at + 1 === value.length - 1 : at === 1;
    next.current = `${row(value[at]!.key)} [data-act="${(by === 1) !== atEnd ? "down" : "up"}"] button`;
    onChange(moved);
  }

  return (
    <div ref={root} className="@container flex min-w-0 flex-col gap-3">
      {value.length > 0 && (
        <ol className="flex min-w-0 flex-col divide-y rounded-lg border bg-card text-card-foreground">
          {value.map((type, at) => {
            const name = type.title.trim() || "Without a name yet";
            const nameless = tried && !type.title.trim();
            const opened = open === type.key || nameless;
            return (
              <li key={type.key} data-type={type.key} className="flex min-w-0 flex-col gap-4 px-4 py-3">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <h2 className="text-ui font-semibold tracking-normal wrap-anywhere">{name}</h2>
                    <p className="text-meta text-muted-foreground">{`${type.minutes} minutes${type.active ? "" : ". Students don't see it"}`}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <button type="button" aria-expanded={opened} aria-controls={`${id}-${type.key}`} className={buttonClasses({ size: "sm" })} onClick={() => setOpen(opened ? undefined : type.key)}>
                      <span>
                        {opened ? "Close" : "Edit"}
                        <span className="sr-only">{` ${name}`}</span>
                      </span>
                    </button>
                    <span data-act="up">
                      <IconButton icon="arrow-up" label={`Move ${name} up`} size="sm" disabled={at === 0} onClick={() => move(at, -1)} />
                    </span>
                    <span data-act="down">
                      <IconButton icon="arrow-down" label={`Move ${name} down`} size="sm" disabled={at === value.length - 1} onClick={() => move(at, 1)} />
                    </span>
                    <IconButton
                      icon="delete"
                      label={`Delete ${name}`}
                      size="sm"
                      onClick={() => {
                        next.current = "[data-add] button";
                        onChange(value.filter((one) => one !== type));
                      }}
                    />
                  </div>
                </div>
                <div id={`${id}-${type.key}`} hidden={!opened} className={opened ? "flex min-w-0 flex-col gap-4 border-t pt-4" : undefined}>
                  {opened && (
                    <>
                      <Field label="Name" help="Such as “Code review”." error={nameless ? "Give it a name." : undefined}>
                        <Input value={type.title} maxLength={letters.title} onValueChange={(title) => set(type, { title })} autoComplete="off" />
                      </Field>
                      <Field label="Length">
                        <Select options={lengths.map((length) => ({ value: String(length), label: `${length} minutes` }))} value={String(type.minutes)} onValueChange={(length) => set(type, { minutes: Number(length) })} />
                      </Field>
                      <Field label="What you do in it" help="A line or two. You can leave it empty.">
                        <Textarea value={type.description} maxLength={letters.description} rows={2} onValueChange={(description) => set(type, { description })} />
                      </Field>
                      <Field label="What a student should write or bring" help="They read it where they write to you. Such as “Send the link to your code, and say what worries you.”">
                        <Textarea value={type.intake} maxLength={letters.intake} rows={2} onValueChange={(intake) => set(type, { intake })} />
                      </Field>
                      <CheckGroup
                        label={`Whether students see ${name}`}
                        options={[{ value: "active", label: "Students can pick it" }]}
                        value={type.active ? ["active"] : []}
                        onValueChange={(checked) => set(type, { active: checked.length > 0 })}
                      />
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div data-add="" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          icon="plus"
          disabled={value.length >= most}
          onClick={() => {
            const made = create();
            next.current = `${row(made.key)} input`;
            setOpen(made.key);
            onChange([...value, made]);
          }}
        >
          Add what you offer
        </Button>
        {value.length >= most && <p className="text-meta text-muted-foreground">{`At most ${most}.`}</p>}
      </div>
    </div>
  );
}
