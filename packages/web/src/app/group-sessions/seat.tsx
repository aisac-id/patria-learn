"use client";

import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { ConfirmDialog } from "@patria/platform-kit/parts/confirm-dialog";
import { Text } from "@patria/platform-kit/parts/text";
import { useState } from "react";
import { groupSessionPath, seatPath, signInPath } from "@/address";
import { useChange } from "@/use-change";
import { seatNo } from "./words";

type Props = {
  session: { id: number; title: string };
  /** What is true for whoever looks. */
  is: "visitor" | "seated" | "free" | "full";
};

/** Takes a seat in a session for many, or gives it up. */
export function Seat({ session, is }: Props) {
  const { send, busy } = useChange();
  const { say } = useAnswer();
  const [problem, setProblem] = useState<string>();
  if (is === "seated")
    return (
      <>
        <Text>You have a seat.</Text>
        <ConfirmDialog
          trigger={{ label: "Give up my seat", variant: "outline" }}
          title="Give up your seat?"
          description="Someone else can take it at once. You can take one again while there are any left."
          confirmLabel="Give it up"
          busyLabel="Giving it up"
          cancelLabel="Keep it"
          errorMessage={problem}
          onConfirm={async () => {
            const got = await send("DELETE", seatPath(session.id));
            if (got.ok) return say({ text: "You gave up your seat." });
            if (got.why === "closed" || got.why === "gone") return say({ text: seatNo(got.why), bad: true });
            setProblem(seatNo(got.why));
            throw new Error(got.why);
          }}
        />
      </>
    );
  if (is === "full") return <Text>When someone gives their seat up, you can take it here.</Text>;
  if (is === "visitor")
    return (
      <ButtonLink href={signInPath(groupSessionPath(session))} variant="primary">
        Sign in to take a seat
      </ButtonLink>
    );
  async function take() {
    const got = await send("PUT", seatPath(session.id));
    say(got.ok ? { text: "You have a seat. The link to the call is on this page." } : { text: seatNo(got.why), bad: true });
  }
  return (
    <Button variant="primary" loading={busy} busyLabel="Taking a seat" onClick={() => void take()}>
      Take a seat
    </Button>
  );
}
