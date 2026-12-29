"use client";

import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { DoneNote } from "@patria/platform-kit/parts/done-note";
import { Form } from "@patria/platform-kit/parts/form";
import { FormBar } from "@patria/platform-kit/parts/form-bar";
import { Hold } from "@patria/platform-kit/parts/hold";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { SaveState } from "@patria/platform-kit/parts/save-state";
import { hasNameless, SessionTypeEditor } from "@patria/platform-kit/parts/session-type-editor";
import { Stack } from "@patria/platform-kit/parts/stack";
import { Text } from "@patria/platform-kit/parts/text";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { focusSoon } from "@/focus";
import { limits, typeLengths } from "@/limits";
import { FoundOffer } from "../../my-courses/found-offer";
import { LeaveGuard } from "../../my-courses/leave-guard";
import { useAskingAgain } from "../../my-courses/use-asking-again";
import { useSaving } from "../../my-courses/use-saving";
import { leaving, saveWords, signingOutLoses } from "../../my-courses/words";
import { sameWords, toFields, withIds, type Fields, type Stored } from "./words";

const form = '[data-page="my-session-types"] form';
/** Only a course's own pages are refused for that. */
const never = () => false;

/** What a mentor offers. Students see it from the moment it is saved, so only the button saves. */
export function TypesForm({ memberId, types, revision }: { memberId: string; types: Stored[]; revision: number }) {
  const router = useRouter();
  const [fields, setFields] = useState(() => toFields(types));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const added = useRef(0);
  /** The numbers of the ones that were new when this page opened. */
  const ids = useRef(new Map<string, number>());
  const saving = useSaving<Fields, { ids: number[] }>({
    memberId,
    path: "/api/my-mentorship/session-types",
    current: toFields(types),
    revision,
    itself: false,
    onSaved: (value, result) => {
      value.types.forEach(({ key }, at) => ids.current.set(key, result.ids[at]!));
      router.refresh();
    },
  });
  const { state, saver, found } = saving;
  useAskingAgain({ saver, state, found: found !== undefined, published: false, refusedAsPublished: never });

  // The page came again with something newer, saved somewhere else.
  useEffect(() => {
    if (saver.startFrom(revision)) setFields(toFields(types));
  }, [types, revision, saver]);
  // What an earlier visit left was saved after all: the page was gone before the answer came.
  useEffect(() => {
    if (found && sameWords(found.value, toFields(types))) saving.settled();
  }, [found, types]); // eslint-disable-line react-hooks/exhaustive-deps

  function set(next: Fields) {
    const numbered = withIds(next, ids.current);
    if (!saving.change(numbered)) return;
    setFields(numbered);
    setDone(false);
  }
  function settle(kept?: Fields) {
    saving.settled();
    if (kept) set(kept);
    focusSoon(() => document.querySelector(`${form} button`));
  }
  async function save() {
    setTried(true);
    if (hasNameless(fields.types)) return focusSoon(() => document.querySelector(`${form} [aria-invalid="true"]`));
    // What was changed while the last save was on its way doesn't have the new numbers yet.
    if (saver.unsaved) set(fields);
    setBusy(true);
    const saved = await saving.saveAll();
    setBusy(false);
    setDone(saved);
    if (saved) setTried(false);
  }

  const problem = state.kind === "problem" ? state : undefined;
  const line = saveWords(state, "session-types", false, false);
  const none = !fields.types.some(({ active }) => active);
  return (
    <Stack gap="lg">
      <PageHeader title="What I offer" description="What students can ask you for, such as a code review. They pick one before they pick a time, and read what to write or bring." />
      {found && <FoundOffer older={found.older} onUse={() => settle(found.value)} onThrowAway={() => settle()} />}
      <Hold when={found !== undefined}>
        <Form onSubmit={() => void save()}>
          <Stack gap="md">
            {none && <Text tone="muted">Students see nothing to pick from now. They ask for a session of your usual length, and say what it is about.</Text>}
            <SessionTypeEditor
              value={fields.types}
              onChange={(next) => set({ types: next })}
              create={() => ({ key: `new-${Date.now()}-${++added.current}`, id: null, title: "", description: "", minutes: 30, intake: "", active: true })}
              lengths={typeLengths}
              most={limits.sessionTypes}
              letters={{ title: limits.typeTitle, description: limits.typeText, intake: limits.typeText }}
              tried={tried}
            />
            {fields.types.length > 0 && <Text tone="muted">Sessions that were booked for one keep its name when students can't pick it any more, but not when you delete it.</Text>}
          </Stack>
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
