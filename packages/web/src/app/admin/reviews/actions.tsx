"use client";

import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button } from "@patria/platform-kit/parts/button";
import { useChange } from "@/use-change";
import { reviewRefused } from "../words";

/** Takes a review off the mentor's page, or puts it back. It asks nothing first, because it can be undone right there. */
export function HideButton({ id, name, hidden }: { id: number; name: string; hidden: boolean }) {
  const { send, busy } = useChange();
  const { say } = useAnswer();
  async function press() {
    const got = await send(hidden ? "DELETE" : "PUT", `/api/admin/reviews/${id}/hidden`);
    if (!got.ok) return say({ text: reviewRefused(got.why), bad: true });
    say({ text: hidden ? `Everyone can read the review by ${name} again.` : `The review by ${name} is hidden.` });
  }
  return (
    <Button size="sm" loading={busy} busyLabel="Changing" onClick={() => void press()}>
      {hidden ? "Show again" : "Hide"}
    </Button>
  );
}
