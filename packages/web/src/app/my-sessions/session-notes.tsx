"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button } from "@patria/platform-kit/parts/button";
import { Dialog } from "@patria/platform-kit/parts/dialog";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Row } from "@patria/platform-kit/parts/row";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useState } from "react";
import { lettersLeft, limits } from "@/limits";
import { findUnsaved, forgetUnsaved, keepUnsaved } from "@/unsaved";
import { useSessionChange, type SessionProps } from "./use-session-change";
import { changeNo, notesNo } from "./words";

/** The mentor writes down what the two talked about, for both. What is typed stays in the tab until it is saved, also when the dialog is closed. */
export function SessionNotes({ session, when }: SessionProps) {
  const { id, notes, mentor, student } = session;
  const kept = [mentor.id, `/my-mentorship#notes-${id}`] as const;
  const { change, busy } = useSessionChange(session);
  const { say } = useAnswer();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(notes);
  const [found, setFound] = useState(false);
  const [problem, setProblem] = useState<string>();

  function turn(next: boolean) {
    setOpen(next);
    setProblem(undefined);
    if (!next) return;
    const typed = findUnsaved<{ text: string }>(...kept)?.value.text;
    setText(typed ?? notes);
    setFound(typed !== undefined && typed !== notes);
  }
  function write(next: string) {
    setText(next);
    if (next === notes) forgetUnsaved(...kept);
    else keepUnsaved(...kept, { value: { text: next }, revision: session.revision });
  }
  function drop() {
    write(notes);
    setFound(false);
  }
  async function press() {
    setProblem(undefined);
    const got = await change({ to: "noted", notes: text });
    if (got.ok) forgetUnsaved(...kept);
    // The list is new by now. What was typed is still in the tab.
    else if (got.why !== "changed" && got.why !== "gone") return setProblem(changeNo(got.why));
    setOpen(false);
    say(got.ok ? { text: `The notes of the session with ${student.name} are saved.` } : { text: got.why === "changed" ? notesNo : changeNo(got.why), bad: true });
  }

  return (
    <Dialog trigger={{ label: notes ? "Change notes" : "Write notes", variant: "outline", size: "sm" }} title={`Notes of the session with ${student.name}`} description={`${when}. ${student.name} reads them too, and nobody else.`} open={open} onOpenChange={turn} keepOnOutsideClick>
      <Form onSubmit={() => void press()}>
        {found && (
          <Alert title="What you typed before isn't saved yet.">
            <Button size="sm" onClick={drop}>
              Go back to what is saved
            </Button>
          </Alert>
        )}
        <Field label="What you talked about, and what comes next" count={lettersLeft(limits.sessionNotes, text)}>
          <Textarea value={text} maxLength={limits.sessionNotes} rows={9} onValueChange={write} />
        </Field>
        {problem && <Alert tone="danger" title={problem} />}
        <Row>
          <Button type="submit" variant="primary" loading={busy} busyLabel="Saving">
            Save notes
          </Button>
        </Row>
      </Form>
    </Dialog>
  );
}
