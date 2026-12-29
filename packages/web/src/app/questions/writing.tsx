"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button } from "@patria/platform-kit/parts/button";
import { Dialog, type DialogProps } from "@patria/platform-kit/parts/dialog";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Row } from "@patria/platform-kit/parts/row";
import { Text } from "@patria/platform-kit/parts/text";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useState } from "react";
import { askPath, questionPath } from "@/address";
import { lettersLeft, limits } from "@/limits";
import { cleanText } from "@/text";
import { findUnsaved, forgetUnsaved, keepUnsaved } from "@/unsaved";
import { useChange } from "@/use-change";
import { questionNo } from "./words";

type WriteProps = Pick<DialogProps, "trigger" | "title" | "description"> & {
  /** Whose text the tab keeps until it is sent. */
  memberId: string;
  method: "POST" | "PUT";
  path: string;
  /** What the text is called in what is sent. */
  name: "text" | "answer";
  label: string;
  about?: string;
  before?: string;
  most: number;
  button: string;
  sent: string;
};

/** One text in a dialog. What is typed stays in the tab until it is sent, also when the dialog is closed. */
function Write({ memberId, method, path, name, label, about, before = "", most, button, sent, ...dialog }: WriteProps) {
  const { send, busy } = useChange();
  const { say } = useAnswer();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(before);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string>();
  function turn(next: boolean) {
    setOpen(next);
    setTried(false);
    setProblem(undefined);
    if (next) setText(findUnsaved<string>(memberId, path)?.value ?? before);
  }
  function write(next: string) {
    setText(next);
    if (cleanText(next) && next !== before) keepUnsaved(memberId, path, { value: next, revision: 0 });
    else forgetUnsaved(memberId, path);
  }
  async function press() {
    setTried(true);
    if (!cleanText(text)) return;
    setProblem(undefined);
    const got = await send(method, path, { [name]: text });
    if (!got.ok) return setProblem(questionNo(got.why));
    forgetUnsaved(memberId, path);
    setOpen(false);
    say({ text: sent });
  }
  return (
    <Dialog {...dialog} open={open} onOpenChange={turn} keepOnOutsideClick>
      <Form onSubmit={() => void press()}>
        {about && <Text>{about}</Text>}
        <Field label={label} error={tried && !cleanText(text) ? "Write something first." : undefined} count={lettersLeft(most, text)}>
          <Textarea value={text} maxLength={most} rows={5} onValueChange={write} />
        </Field>
        {problem && <Alert tone="danger" title={problem} />}
        <Row>
          <Button type="submit" variant="primary" loading={busy} busyLabel="Sending">
            {button}
          </Button>
        </Row>
      </Form>
    </Dialog>
  );
}

/** A reader asks the author of a lesson. */
export const AskQuestion = ({ memberId, lesson, author }: { memberId: string; lesson: number; author: string }) => (
  <Write
    memberId={memberId}
    trigger={{ label: "Ask a question", variant: "outline", size: "sm" }}
    title="Ask about this lesson"
    description={`${author} answers under the lesson. From then on everyone can read both, with your name.`}
    method="POST"
    path={askPath(lesson)}
    name="text"
    label="Your question"
    most={limits.question}
    button="Send"
    sent={`Sent. Until ${author} answers, only the two of you and the admins see it.`}
  />
);

/** The author answers, or changes what they answered. */
export const AnswerQuestion = ({ memberId, id, asker, text, answer }: { memberId: string; id: number; asker: string; text: string; answer?: string }) => (
  <Write
    memberId={memberId}
    trigger={answer === undefined ? { label: "Answer", variant: "primary", size: "sm" } : { label: "Change answer", variant: "outline", size: "sm" }}
    title={`Answer ${asker}`}
    description="Everyone who reads the lesson sees the question and your answer."
    method="PUT"
    path={`${questionPath(id)}/answer`}
    name="answer"
    label="Your answer"
    about={text}
    before={answer}
    most={limits.questionAnswer}
    button="Publish"
    sent={`Your answer to ${asker} is under the lesson now.`}
  />
);

/** Hides a question or shows it again, or takes one's own back. It asks nothing first for what can be undone right there. */
export function QuestionButton({ id, asker, act }: { id: number; asker: string; act: "hide" | "show" | "take-back" }) {
  const { send, busy } = useChange();
  const { say } = useAnswer();
  const [label, sent] = {
    hide: ["Hide", `Readers don't see the question of ${asker} any more.`],
    show: ["Show again", `The question of ${asker} is back.`],
    "take-back": ["Take back", "Your question is gone."],
  }[act] as [string, string];
  async function press() {
    const got = await (act === "take-back" ? send("DELETE", questionPath(id)) : send(act === "hide" ? "PUT" : "DELETE", `${questionPath(id)}/hidden`));
    say(got.ok ? { text: sent } : { text: questionNo(got.why), bad: true });
  }
  return (
    <Button size="sm" loading={busy} busyLabel="Changing" onClick={() => void press()}>
      {label}
    </Button>
  );
}
