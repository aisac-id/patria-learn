"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button } from "@patria/platform-kit/parts/button";
import { ConfirmDialog } from "@patria/platform-kit/parts/confirm-dialog";
import { Dialog } from "@patria/platform-kit/parts/dialog";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Input } from "@patria/platform-kit/parts/input";
import { RadioGroup } from "@patria/platform-kit/parts/radio-group";
import { Row } from "@patria/platform-kit/parts/row";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useEffect, useId, useRef, useState } from "react";
import { feedbackApi, workApi } from "@/address";
import { focusSoon } from "@/focus";
import { lettersLeft, limits } from "@/limits";
import { newSave } from "@/saving";
import { findUnsaved, forgetUnsaved, keepUnsaved } from "@/unsaved";
import { useChange } from "@/use-change";
import { feedbackProblems, linkProblem, workNo } from "./words";

/** Keeps what is typed in the tab until it is sent. */
function useKept<Fields>(memberId: string, path: string, start: Fields) {
  const [fields, setFields] = useState(start);
  // Read after the first drawing, because the server doesn't know about it.
  useEffect(() => {
    const kept = findUnsaved<Fields>(memberId, path)?.value;
    if (kept) setFields(kept);
  }, [memberId, path]);
  function set(part: Partial<Fields>) {
    const next = { ...fields, ...part };
    setFields(next);
    keepUnsaved(memberId, path, { value: next, revision: 0 });
  }
  return { fields, set, forget: () => forgetUnsaved(memberId, path) };
}

/** Sends once, also when the button is pressed twice. The same thing again keeps its id, so an answer that got lost does nothing twice. */
function useSend() {
  const { send, busy } = useChange();
  const last = useRef<{ what: string; save: string }>(null);
  const sent = useRef(false);
  async function put(path: string, input: object) {
    if (sent.current) return undefined;
    sent.current = true;
    const what = JSON.stringify(input);
    if (last.current?.what !== what) last.current = { what, save: newSave() };
    const got = await send("PUT", path, { ...input, save: last.current.save, by: "hand" });
    sent.current = false;
    return got;
  }
  return { put, busy };
}

type Before = { link: string; notes: string; revision: number };
type HandInProps = { memberId: string; assignment: { id: number; title: string }; author: string; before?: Before; onSent?: () => void };

/** A student hands in a link to what they built. */
export function HandIn({ memberId, assignment, author, before, onSent }: HandInProps) {
  const path = workApi(assignment.id);
  const linkId = useId();
  const { fields, set, forget } = useKept(memberId, path, { link: before?.link ?? "", notes: before?.notes ?? "" });
  const { put, busy } = useSend();
  const { say } = useAnswer();
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string>();
  const wrong = linkProblem(fields.link);
  async function press() {
    setTried(true);
    if (wrong) return focusSoon(() => document.getElementById(linkId));
    setProblem(undefined);
    const got = await put(path, { ...fields, revision: before?.revision ?? 0 });
    if (!got) return;
    if (!got.ok) return setProblem(workNo(got.why, "student", author));
    forget();
    onSent?.();
    say({ text: `Handed in. Only you and ${author} see it.` });
  }
  return (
    <Form onSubmit={() => void press()}>
      <Field label="Link to your work" id={linkId} help={`A page that ${author} can open, such as a repository, a file in Figma or your site.`} error={tried ? wrong : undefined}>
        <Input value={fields.link} maxLength={limits.link} autoComplete="off" onValueChange={(link) => set({ link })} />
      </Field>
      <Field label="What do you want to say about it?" help="What went well, or where you are stuck. You can leave it empty." count={lettersLeft(limits.workNotes, fields.notes)}>
        <Textarea value={fields.notes} maxLength={limits.workNotes} rows={4} onValueChange={(notes) => set({ notes })} />
      </Field>
      {problem && <Alert tone="danger" title={problem} />}
      <Row>
        <Button type="submit" variant="primary" loading={busy} busyLabel="Sending">
          Hand in
        </Button>
      </Row>
    </Form>
  );
}

/** Something else instead of what was handed in, or the same link after more work on it. */
export function HandInAgain({ before, ...props }: HandInProps & { before: Before }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen} keepOnOutsideClick trigger={{ label: "Hand in again", variant: "outline", size: "sm" }} title={`Hand in “${props.assignment.title}” again`} description={`${props.author} sees this instead of what was there. The same link is fine when the work behind it changed.`}>
      <HandIn {...props} before={before} onSent={() => setOpen(false)} />
    </Dialog>
  );
}

export function TakeBack({ assignment: { id, title }, answered }: { assignment: { id: number; title: string }; answered: boolean }) {
  const { send } = useChange();
  const { say } = useAnswer();
  const [problem, setProblem] = useState<string>();
  return (
    <ConfirmDialog
      trigger={{ label: "Take back", variant: "outline", size: "sm" }}
      title={`Take back your work for “${title}”?`}
      description={`Nobody sees it any more${answered ? ", and the feedback on it is deleted too" : ""}. This can't be undone.`}
      confirmLabel="Take back"
      busyLabel="Taking it back"
      tone="danger"
      errorMessage={problem}
      onConfirm={async () => {
        const got = await send("DELETE", workApi(id));
        // Gone already is what they wanted.
        if (got.ok || got.why === "gone") return say({ text: "Your work is gone from here." });
        setProblem(workNo(got.why, "student", "The author").replace("Not sent.", "Not taken back."));
        throw new Error(got.why);
      }}
    />
  );
}

type Said = { state: "" | "reviewed" | "needs_revision"; feedback: string };
type FeedbackProps = { memberId: string; work: { id: number; revision: number; title: string }; student: string; before?: Said };

/** The author of the course says what they think of it. */
export function GiveFeedback(props: FeedbackProps) {
  const [open, setOpen] = useState(false);
  const { student, work, before } = props;
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      keepOnOutsideClick
      trigger={before ? { label: "Change feedback", variant: "outline", size: "sm" } : { label: "Give feedback", variant: "primary", size: "sm" }}
      title={`Feedback for ${student}`}
      description={`On “${work.title}”. Only the two of you see it.`}
    >
      <Feedback {...props} onSent={() => setOpen(false)} />
    </Dialog>
  );
}

function Feedback({ memberId, work, student, before = { state: "", feedback: "" }, onSent }: FeedbackProps & { onSent: () => void }) {
  const path = feedbackApi(work.id);
  const [stateId, textId] = [useId(), useId()];
  const { fields, set, forget } = useKept<Said>(memberId, path, before);
  const { put, busy } = useSend();
  const { say } = useAnswer();
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string>();
  const wrong = feedbackProblems(fields);
  async function press() {
    setTried(true);
    if (wrong.state) return focusSoon(() => document.querySelector<HTMLElement>(`#${CSS.escape(stateId)} [role=radio]`));
    if (wrong.feedback) return focusSoon(() => document.getElementById(textId));
    setProblem(undefined);
    const got = await put(path, { ...fields, revision: work.revision });
    if (!got) return;
    if (!got.ok) return setProblem(workNo(got.why, "mentor", student));
    forget();
    onSent();
    say({ text: `${student} sees your feedback now.` });
  }
  return (
    <Form onSubmit={() => void press()}>
      <Field label="Is it done?" id={stateId} error={tried ? wrong.state : undefined}>
        <RadioGroup
          options={[
            { value: "reviewed", label: "Yes", hint: "It does what the assignment asks." },
            { value: "needs_revision", label: "Not yet", hint: `${student} reads what to change, and can hand it in again.` },
          ]}
          value={fields.state}
          onValueChange={(state) => set({ state: state as Said["state"] })}
        />
      </Field>
      <Field label="Your feedback" id={textId} help="What is good about it, and one or two things to try next." error={tried ? wrong.feedback : undefined} count={lettersLeft(limits.workFeedback, fields.feedback)}>
        <Textarea value={fields.feedback} maxLength={limits.workFeedback} rows={6} onValueChange={(feedback) => set({ feedback })} />
      </Field>
      {problem && <Alert tone="danger" title={problem} />}
      <Row>
        <Button type="submit" variant="primary" loading={busy} busyLabel="Sending">
          Send
        </Button>
      </Row>
    </Form>
  );
}
