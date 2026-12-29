"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { DoneNote } from "@patria/platform-kit/parts/done-note";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { FormBar } from "@patria/platform-kit/parts/form-bar";
import { Hold } from "@patria/platform-kit/parts/hold";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { SaveState } from "@patria/platform-kit/parts/save-state";
import { hasProblem, ScheduleEditor, type Schedule } from "@patria/platform-kit/parts/schedule-editor";
import type { SearchOption } from "@patria/platform-kit/parts/search-select";
import { Section } from "@patria/platform-kit/parts/section";
import { Select } from "@patria/platform-kit/parts/select";
import { Stack } from "@patria/platform-kit/parts/stack";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { focusSoon } from "@/focus";
import { limits, sessionLengths } from "@/limits";
import type { MyHours } from "@/server/availability";
import { dateAt } from "@/time-zone";
import { FoundOffer } from "../../my-courses/found-offer";
import { LeaveGuard } from "../../my-courses/leave-guard";
import { useAskingAgain } from "../../my-courses/use-asking-again";
import { useSaving } from "../../my-courses/use-saving";
import { leaving, saveWords, signingOutLoses } from "../../my-courses/words";
import { aheadProblem, aheads, asChoice, fromChoice, fromSchedule, notices, pauses, perDays, perWeeks, toSchedule } from "./words";

type Props = {
  memberId: string;
  /** What the server has. */
  hours: MyHours;
  revision: number;
  open: boolean;
  suspended: boolean;
  /** When the page was made, so that the server and the browser agree on which day it is. */
  now: number;
  zones: SearchOption[];
};
type Rules = Pick<MyHours, "pauseMinutes" | "noticeHours" | "daysAhead" | "perDay" | "perWeek">;
type Fields = { schedule: Schedule; rules: Rules };

const toFields = (hours: MyHours): Fields => ({ schedule: toSchedule(hours), rules: { pauseMinutes: hours.pauseMinutes, noticeHours: hours.noticeHours, daysAhead: hours.daysAhead, perDay: hours.perDay ?? null, perWeek: hours.perWeek ?? null } });
/** In the order in which the server gives them, so two of them can be compared as text. */
const toHours = ({ schedule, rules }: Fields): MyHours => {
  const { timeZone, sessionMinutes, week, days } = fromSchedule(schedule);
  return { timeZone, sessionMinutes, ...rules, week, days };
};
const editor = '[data-page="my-hours"] form';
/** Only a course's own pages are refused for that. */
const never = () => false;

/** When a mentor has time. Students can ask for it from the moment it is saved, so only the button saves. */
export function HoursForm({ memberId, hours, revision, open, suspended, now, zones }: Props) {
  const router = useRouter();
  const [fields, setFields] = useState(() => toFields(hours));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const added = useRef(0);
  const saving = useSaving<MyHours>({ memberId, path: "/api/my-mentorship/availability", current: hours, revision, itself: false, onSaved: () => router.refresh() });
  const { state, saver, found } = saving;
  useAskingAgain({ saver, state, found: found !== undefined, published: false, refusedAsPublished: never });

  // The page came again with something newer, saved somewhere else.
  useEffect(() => {
    if (saver.startFrom(revision)) setFields(toFields(hours));
  }, [hours, revision, saver]);
  // What an earlier visit left was saved after all: the page was gone before the answer came.
  useEffect(() => {
    if (found && JSON.stringify(found.value) === JSON.stringify(hours)) saving.settled();
  }, [found, hours]); // eslint-disable-line react-hooks/exhaustive-deps

  function set(next: Fields) {
    if (!saving.change(toHours(next))) return;
    setFields(next);
    setDone(false);
  }
  const { schedule, rules } = fields;
  const setRule = (rule: Partial<Rules>) => set({ ...fields, rules: { ...rules, ...rule } });
  function settle(kept?: MyHours) {
    saving.settled();
    if (kept) set(toFields(kept));
    focusSoon(() => document.querySelector(`${editor} button`));
  }
  const tooSoon = aheadProblem(rules);
  async function save() {
    // Each problem is said where it is, from the moment it is there.
    if (hasProblem(schedule) || tooSoon) return focusSoon(() => document.querySelector(`${editor} [aria-invalid="true"]`));
    setBusy(true);
    const saved = await saving.saveAll();
    setBusy(false);
    setDone(saved);
  }

  const problem = state.kind === "problem" ? state : undefined;
  const line = saveWords(state, "hours", false, false);
  const none = ![...schedule.week, ...schedule.days.map((day) => day.ranges)].some((ranges) => ranges.length);
  return (
    <Stack gap="lg">
      <PageHeader title="My hours" description="When you have time for a session. Students see the free times that come out of it, never these hours." />
      {suspended ? (
        <Alert tone="danger" title="An admin suspended your page, so nobody can see your free times now." />
      ) : (
        !open && <Alert title="You're closed for new sessions, so nobody sees your free times. You can open on your mentor page." />
      )}
      {found && <FoundOffer older={found.older} onUse={() => settle(found.value)} onThrowAway={() => settle()} />}
      <Hold when={found !== undefined}>
        <Form onSubmit={() => void save()}>
          <Stack gap="lg">
            <ScheduleEditor
              value={schedule}
              onChange={(next) => set({ ...fields, schedule: next })}
              timeZones={zones}
              lengths={[...sessionLengths]}
              today={dateAt(schedule.timeZone, now)}
              maxRanges={limits.hoursPerWeek}
              maxDays={limits.daysThatDiffer}
              newKey={() => `new-${++added.current}`}
            />
            <Section title="When students can ask">
              <Field label="Pause between two sessions">
                <Select options={pauses(rules.pauseMinutes)} value={String(rules.pauseMinutes)} onValueChange={(minutes) => setRule({ pauseMinutes: Number(minutes) })} />
              </Field>
              <Field label="Shortest notice" help="Nobody can ask for a time that is sooner than this.">
                <Select options={notices(rules.noticeHours)} value={String(rules.noticeHours)} onValueChange={(notice) => setRule({ noticeHours: Number(notice) })} />
              </Field>
              <Field label="How far ahead" error={tooSoon}>
                <Select options={aheads(rules.daysAhead)} value={String(rules.daysAhead)} onValueChange={(days) => setRule({ daysAhead: Number(days) })} />
              </Field>
            </Section>
            <Section title="How many sessions you take" description="On a day or in a week that is full, students see no free times. What is asked for, confirmed or done counts. What is declined or cancelled doesn't.">
              <Field label="At most in a day">
                <Select options={perDays(rules.perDay)} value={asChoice(rules.perDay)} onValueChange={(most) => setRule({ perDay: fromChoice(most) })} />
              </Field>
              <Field label="At most in a week" help="From Monday to Sunday, where you are.">
                <Select options={perWeeks(rules.perWeek)} value={asChoice(rules.perWeek)} onValueChange={(most) => setRule({ perWeek: fromChoice(most) })} />
              </Field>
            </Section>
          </Stack>
          <FormBar notes={<DoneNote text={done ? (none ? "Saved. Without hours there is no time to ask for." : "Saved.") : undefined} />}>
            <SaveState state={line.kind} byButton onRetry={state.kind === "retrying" || (problem && !problem.final) ? () => void save() : undefined}>
              {line.text}
            </SaveState>
            {problem?.why === "signed-out" && (
              <ButtonLink href="/sign-in" newTab>
                Sign in in a new tab
              </ButtonLink>
            )}
            {problem?.why === "changed" && <Button onClick={() => window.location.reload()}>Reload</Button>}
            <Button type="submit" variant="primary" loading={busy} busyLabel="Saving" disabled={problem?.final}>
              Save
            </Button>
          </FormBar>
        </Form>
      </Hold>
      <LeaveGuard ask={() => saver.unsaved} description={leaving(false)} beforeSignOut={async () => (saver.unsaved || found ? { description: signingOutLoses(false), changes: true } : undefined)} />
    </Stack>
  );
}
