"use client";

import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button } from "@patria/platform-kit/parts/button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { change } from "@/change";
import { hideNo } from "./setup";

/** Puts the list of first steps away, such as for someone who only writes courses. */
export function HideSetup() {
  const router = useRouter();
  const { say } = useAnswer();
  const [busy, setBusy] = useState(false);
  async function hide() {
    setBusy(true);
    const answer = await change("POST", "/api/my-mentorship/checklist/dismiss");
    setBusy(false);
    if (!answer.ok) return say({ text: hideNo(answer.why), bad: true });
    say({ text: "The list is gone. Your page and your hours are still at the top of this page." });
    router.refresh();
  }
  return (
    <Button size="sm" loading={busy} busyLabel="Hiding" onClick={() => void hide()}>
      Hide this list
    </Button>
  );
}
