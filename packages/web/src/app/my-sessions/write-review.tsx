"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button } from "@patria/platform-kit/parts/button";
import { CheckGroup } from "@patria/platform-kit/parts/check-group";
import { Dialog } from "@patria/platform-kit/parts/dialog";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Row } from "@patria/platform-kit/parts/row";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useState } from "react";
import { reviewPath } from "@/address";
import { lettersLeft, limits } from "@/limits";
import { reviewTags } from "@/review-tags";
import { cleanText } from "@/text";
import { useChange } from "@/use-change";
import type { SessionProps } from "./use-session-change";
import { nothingSaid, reviewNo } from "./words";

/** The student says how a session was, once and for everyone. */
export function WriteReview({ session, when }: SessionProps) {
  const { mentor } = session;
  const { send, busy } = useChange();
  const { say } = useAnswer();
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string>();
  const error = tags.length || cleanText(comment) ? undefined : nothingSaid;

  async function press() {
    setTried(true);
    if (error) return;
    setProblem(undefined);
    const got = await send("POST", reviewPath(session.id), { comment, tags });
    // The list is new by now, and the button that opened this may have left it.
    if (!got.ok && got.why !== "changed" && got.why !== "gone") return setProblem(reviewNo(got.why));
    setOpen(false);
    say(got.ok ? { text: `Thank you. Your review is on the page of ${mentor.name} now.` } : { text: reviewNo(got.why), bad: true });
  }

  return (
    <Dialog trigger={{ label: "Write a review", variant: "outline", size: "sm" }} title={`How was the session with ${mentor.name}?`} description={`${when}. Everyone can read this on the page of ${mentor.name}, with your name. You can't change it afterwards.`} open={open} onOpenChange={setOpen} keepOnOutsideClick>
      <Form onSubmit={() => void press()}>
        <Field label="What was good?">
          <CheckGroup options={reviewTags.map((tag) => ({ value: tag, label: tag }))} value={tags} onValueChange={setTags} />
        </Field>
        <Field label="In your own words" help="What did you learn, or what can you do now?" error={tried ? error : undefined} count={lettersLeft(limits.review, comment)}>
          <Textarea value={comment} maxLength={limits.review} rows={4} onValueChange={setComment} />
        </Field>
        {problem && <Alert tone="danger" title={problem} />}
        <Row>
          <Button type="submit" variant="primary" loading={busy} busyLabel="Publishing">
            Publish
          </Button>
        </Row>
      </Form>
    </Dialog>
  );
}
