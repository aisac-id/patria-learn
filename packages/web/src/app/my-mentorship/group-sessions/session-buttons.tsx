"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { ConfirmDialog } from "@patria/platform-kit/parts/confirm-dialog";
import { Dialog } from "@patria/platform-kit/parts/dialog";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Row } from "@patria/platform-kit/parts/row";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useRef, useState } from "react";
import { groupSessionApi } from "@/address";
import { lettersLeft, limits } from "@/limits";
import { newSave } from "@/saving";
import type { GroupSession } from "@/server/group-sessions";
import { cleanText } from "@/text";
import { useChange } from "@/use-change";
import { noReason } from "../../my-sessions/words";
import { planNo } from "../../group-sessions/words";

type Props = { session: Pick<GroupSession, "id" | "title" | "going" | "status" | "startsAt" | "endsAt" | "revision">; now: Date; /** Whether their page is shown, so they can change it. */ changes: boolean };

/** What a mentor can do with a session for many of theirs. */
export function SessionButtons({ session, now, changes }: Props) {
  const { id, status, startsAt, endsAt } = session;
  if (status !== "scheduled") return null;
  return (
    <>
      {changes && startsAt > now && (
        <ButtonLink href={`/my-mentorship/group-sessions/${id}`} size="sm">
          Change
        </ButtonLink>
      )}
      {startsAt <= now && <TookPlace session={session} />}
      {endsAt > now && <CallOff session={session} />}
    </>
  );
}

/** Sends how it ended. Pressed again it is the same save, so an answer that got lost does no harm. */
function useEnd({ id, revision }: Props["session"]) {
  const { send, busy } = useChange();
  const save = useRef(newSave());
  return { busy, end: (how: { to: "completed" } | { to: "cancelled"; reason: string }) => send("PUT", `${groupSessionApi(id)}/end`, { ...how, revision, save: save.current, by: "hand" }) };
}

function CallOff({ session }: Pick<Props, "session">) {
  const { title, going } = session;
  const { end, busy } = useEnd(session);
  const { say } = useAnswer();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string>();
  const people = going === 1 ? "1 person has" : `${going} people have`;
  async function press() {
    setTried(true);
    if (!cleanText(reason)) return;
    setProblem(undefined);
    const got = await end({ to: "cancelled", reason });
    if (!got.ok && got.why !== "changed" && got.why !== "gone") return setProblem(planNo(got.why));
    setOpen(false);
    say(got.ok ? { text: `“${title}” is called off.` } : { text: planNo(got.why), bad: true });
  }
  return (
    <Dialog trigger={{ label: "Call off", variant: "outline", size: "sm" }} title={`Call off “${title}”?`} description={`${going ? `${people} a seat. ` : ""}This can't be taken back.`} open={open} onOpenChange={setOpen} keepOnOutsideClick>
      <Form onSubmit={() => void press()}>
        <Field label="Why?" help="Who has a seat reads this." error={tried && !cleanText(reason) ? noReason : undefined} count={lettersLeft(limits.sessionNote, reason)}>
          <Textarea value={reason} maxLength={limits.sessionNote} rows={3} onValueChange={setReason} />
        </Field>
        {problem && <Alert tone="danger" title={problem} />}
        <Row>
          <Button type="submit" variant="destructive" loading={busy} busyLabel="Calling off">
            Call off
          </Button>
        </Row>
      </Form>
    </Dialog>
  );
}

function TookPlace({ session }: Pick<Props, "session">) {
  const { title } = session;
  const { end } = useEnd(session);
  const { say } = useAnswer();
  const [problem, setProblem] = useState<string>();
  return (
    <ConfirmDialog
      trigger={{ label: "Mark as completed", variant: "outline", size: "sm" }}
      title={`Did “${title}” take place?`}
      description="Everyone then sees it as completed, and nobody can take a seat any more. This can't be taken back."
      confirmLabel="Yes, it did"
      busyLabel="Marking"
      errorMessage={problem}
      onConfirm={async () => {
        const got = await end({ to: "completed" });
        if (got.ok) return say({ text: `“${title}” is completed.` });
        if (got.why === "changed" || got.why === "gone") return say({ text: planNo(got.why), bad: true });
        setProblem(planNo(got.why));
        throw new Error(got.why);
      }}
    />
  );
}
