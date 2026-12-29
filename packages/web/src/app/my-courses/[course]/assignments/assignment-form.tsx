"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Input } from "@patria/platform-kit/parts/input";
import { Row } from "@patria/platform-kit/parts/row";
import { Select } from "@patria/platform-kit/parts/select";
import { Stack } from "@patria/platform-kit/parts/stack";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { assignmentApi } from "@/address";
import { change } from "@/change";
import { focusSoon } from "@/focus";
import { lettersLeft as left, limits } from "@/limits";
import { newSave } from "@/saving";
import { findUnsaved, forgetUnsaved, keepUnsaved } from "@/unsaved";
import { assignmentNo, problems, theEnd, toInput, type Fields } from "../../../assignments/words";

type Props = {
  memberId: string;
  course: { id: number; chapters: { id: number; title: string }[] };
  /** The one to change. Without it, it is a new one. */
  assignment?: { id: number; revision: number };
  start: Fields;
};

const order = ["title", "instructions"] as const;
const idOf = (name: keyof Fields) => `assignment-${name}`;

/** The author of a course writes an assignment. What is typed stays in the tab until it is sent. */
export function AssignmentForm({ memberId, course, assignment, start }: Props) {
  const router = useRouter();
  const path = assignment ? assignmentApi(assignment.id) : `/api/my-courses/${course.id}/assignments`;
  const revision = assignment?.revision ?? 0;
  const [fields, setFields] = useState(start);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, startTransition] = useTransition();
  const [problem, setProblem] = useState<string>();
  const last = useRef<{ what: string; save: string }>(null);
  const sent = useRef(false);
  const chapters = [...course.chapters.map(({ id, title }) => ({ value: String(id), label: `After “${title || "a chapter without a title"}”` })), { value: theEnd, label: "At the end of the course" }];
  // Read after the first drawing, because the server doesn't know about it.
  useEffect(() => {
    const kept = findUnsaved<Fields>(memberId, path);
    if (kept?.revision === revision) setFields(kept.value);
  }, [memberId, path, revision]);
  // Two fields can change between two drawings: both were typed in before the page's script worked.
  const latest = useRef(fields);
  useLayoutEffect(() => {
    latest.current = fields;
  }, [fields]);
  function set(part: Partial<Fields>) {
    latest.current = { ...latest.current, ...part };
    setFields(latest.current);
    keepUnsaved(memberId, path, { value: latest.current, revision });
    setProblem(undefined);
  }
  // A chapter that was deleted since can't be picked any more.
  const chapter = chapters.some(({ value }) => value === fields.chapter) ? fields.chapter : theEnd;
  const wrong = tried ? problems(fields) : {};

  async function press() {
    setTried(true);
    const found = problems(fields);
    const first = order.find((name) => found[name]);
    if (first) return focusSoon(() => document.getElementById(idOf(first)));
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setProblem(undefined);
    const input = toInput({ ...fields, chapter });
    const what = JSON.stringify(input);
    // The same one again keeps its id, so an answer that got lost adds nothing twice.
    if (last.current?.what !== what) last.current = { what, save: newSave() };
    const got = await change(assignment ? "PUT" : "POST", path, { ...input, revision, save: last.current.save, by: "hand" });
    sent.current = false;
    setBusy(false);
    if (!got.ok) return setProblem(assignmentNo(got.why));
    forgetUnsaved(memberId, path);
    startTransition(() => router.push(`/my-courses/${course.id}#practice`));
  }

  return (
    <Form onSubmit={() => void press()}>
      <Stack gap="md">
        <Field label="Title" id={idOf("title")} help="What they build, such as “A card for a recipe”." error={wrong.title} count={left(limits.assignmentTitle, fields.title)}>
          <Input value={fields.title} maxLength={limits.assignmentTitle} onValueChange={(title) => set({ title })} autoComplete="off" />
        </Field>
        <Field label="What to do" id={idOf("instructions")} help="What it has to do in the end, and how they know it is done. Small is better: an evening of work." error={wrong.instructions} count={left(limits.assignmentText, fields.instructions)}>
          <Textarea value={fields.instructions} maxLength={limits.assignmentText} rows={10} onValueChange={(instructions) => set({ instructions })} />
        </Field>
        <Field label="Where does it come?">
          <Select value={chapter} options={chapters} onValueChange={(next) => set({ chapter: next })} />
        </Field>
        {problem && <Alert tone="danger" title={problem} />}
        <Row>
          <Button type="submit" variant="primary" loading={busy || leaving} busyLabel={assignment ? "Saving" : "Adding"}>
            {assignment ? "Save" : "Add it"}
          </Button>
          <ButtonLink href={`/my-courses/${course.id}#practice`} variant="ghost">
            {assignment ? "Back without saving" : "Back"}
          </ButtonLink>
        </Row>
      </Stack>
    </Form>
  );
}
