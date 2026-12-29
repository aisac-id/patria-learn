"use client";

import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { CheckGroup } from "@patria/platform-kit/parts/check-group";
import { DoneNote } from "@patria/platform-kit/parts/done-note";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { FormBar } from "@patria/platform-kit/parts/form-bar";
import { Hold } from "@patria/platform-kit/parts/hold";
import { Input } from "@patria/platform-kit/parts/input";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { RadioGroup } from "@patria/platform-kit/parts/radio-group";
import { SaveState } from "@patria/platform-kit/parts/save-state";
import { Section } from "@patria/platform-kit/parts/section";
import { Select } from "@patria/platform-kit/parts/select";
import { Stack } from "@patria/platform-kit/parts/stack";
import { Text } from "@patria/platform-kit/parts/text";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { focusSoon } from "@/focus";
import { lettersLeft as left, limits } from "@/limits";
import { FoundOffer } from "../my-courses/found-offer";
import { LeaveGuard } from "../my-courses/leave-guard";
import { useAskingAgain } from "../my-courses/use-asking-again";
import { useSaving } from "../my-courses/use-saving";
import { leaving, saveWords, signingOutLoses } from "../my-courses/words";
import { links, wrong, type Fields } from "./words";

type Props = {
  memberId: string;
  settings: Fields;
  revision: number;
  zones: { value: string; label: string }[];
  topics: { id: number; name: string }[];
  mentor: boolean;
  /** Whether this site sends mail at all. */
  mails: boolean;
};

const idOf = (name: keyof Fields) => `settings-${name}`;
/** Only a course's own pages are refused for that. */
const never = () => false;

/** What a member sets for themselves. Only the button saves it: a mentor may read some of it. */
export function SettingsForm({ memberId, settings, revision, zones, topics, mentor, mails }: Props) {
  const router = useRouter();
  const [fields, setFields] = useState(settings);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Two fields can change between two drawings: both were typed in before the page's script worked.
  const latest = useRef(fields);
  useLayoutEffect(() => {
    latest.current = fields;
  });
  const saving = useSaving<Fields>({ memberId, path: "/api/account/settings", current: settings, revision, itself: false, onSaved: () => router.refresh() });
  const { state, saver, found } = saving;
  useAskingAgain({ saver, state, found: found !== undefined, published: false, refusedAsPublished: never });

  // The page came again with something newer, saved somewhere else.
  useEffect(() => {
    if (saver.startFrom(revision)) setFields(settings);
  }, [settings, revision, saver]);
  // What an earlier visit left was saved after all: the page was gone before the answer came.
  useEffect(() => {
    if (found && JSON.stringify(found.value) === JSON.stringify(settings)) saving.settled();
  }, [found, settings]); // eslint-disable-line react-hooks/exhaustive-deps

  function set(part: Partial<Fields>) {
    const next = { ...latest.current, ...part };
    if (!saving.change(next)) return;
    setFields((latest.current = next));
    setDone(false);
  }
  function settle(kept?: Fields) {
    saving.settled();
    if (kept) set(kept);
    focusSoon(() => document.getElementById(idOf("timeZone")));
  }
  async function save() {
    setTried(true);
    const found = wrong(latest.current);
    const first = links.find(({ name }) => found[name]);
    if (first) return focusSoon(() => document.getElementById(idOf(first.name)));
    setBusy(true);
    const saved = await saving.saveAll();
    setBusy(false);
    setDone(saved);
  }

  const errors = tried ? wrong(fields) : {};
  const problem = state.kind === "problem" ? state : undefined;
  const line = saveWords(state, "settings", false, false);
  return (
    <Stack gap="lg">
      <PageHeader title="Settings" description="Only you see this page." />
      {found && <FoundOffer older={found.older} onUse={() => settle(found.value)} onThrowAway={() => settle()} />}
      <Hold when={found !== undefined}>
        <Form onSubmit={() => void save()}>
          <Section title="For you">
            <Field label="Your time zone" id={idOf("timeZone")} help={mentor ? "For the mails about your sessions. Your mentor page has one of its own, for the hours you give." : "For the mails about your sessions."}>
              <Select placeholder="Choose the city closest to you" options={zones} value={fields.timeZone || null} onValueChange={(timeZone) => set({ timeZone })} />
            </Field>
            {topics.length > 0 && (
              <Field label="Topics you would like to learn about" help={`At most ${limits.interests}. Only you see them.`}>
                <CheckGroup options={topics.map(({ id, name }) => ({ value: String(id), label: name }))} value={fields.topics.map(String)} onValueChange={(picked) => set({ topics: picked.map(Number) })} most={limits.interests} />
              </Field>
            )}
          </Section>
          <Section title="About you, for your mentor" description="So a mentor can prepare. Only a mentor you asked for a session reads this, next to that session. You can leave all of it empty.">
            <Field label="What you do now" id={idOf("roleNow")} help="Such as “CS student” or “Junior frontend developer”." count={left(limits.roleNow, fields.roleNow)}>
              <Input value={fields.roleNow} maxLength={limits.roleNow} onValueChange={(roleNow) => set({ roleNow })} autoComplete="organization-title" />
            </Field>
            <Field label="What you want to reach" id={idOf("goals")} count={left(limits.goals, fields.goals)}>
              <Textarea value={fields.goals} maxLength={limits.goals} rows={5} onValueChange={(goals) => set({ goals })} />
            </Field>
            {links.map(({ name, label }) => (
              <Field key={name} label={label} id={idOf(name)} error={errors[name]}>
                <Input type="url" value={fields[name]} onValueChange={(typed) => set({ [name]: typed })} autoComplete="off" />
              </Field>
            ))}
          </Section>
          <Section title="Mail">
            <Field label="Mails about your sessions" help={mails ? undefined : "This site sends no mail for now. What you pick here counts once it does."}>
              <RadioGroup
                options={[
                  { value: "yes", label: "Send them", hint: "When someone asks for, confirms, moves or cancels a session with you, and before one starts. Also about a group session you have a seat in, and when a mentor has free times and you asked to hear about it." },
                  { value: "no", label: "Send none", hint: "You find all of it on this site." },
                ]}
                value={fields.wantsMail ? "yes" : "no"}
                onValueChange={(value) => set({ wantsMail: value === "yes" })}
              />
            </Field>
            <Text tone="muted">
              <TextLink href="/privacy">What we keep about you</TextLink> says it all in one place.
            </Text>
          </Section>
          <FormBar notes={<DoneNote text={done ? "Saved." : undefined} />}>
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
