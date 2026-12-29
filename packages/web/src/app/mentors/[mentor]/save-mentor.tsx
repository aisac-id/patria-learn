"use client";

import { Answer } from "@patria/platform-kit/parts/answer";
import { Button } from "@patria/platform-kit/parts/button";
import { Row } from "@patria/platform-kit/parts/row";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { savedMentorApi } from "@/address";
import { change } from "@/change";
import { mentorRefused } from "../../my-learning/words";

type Kept = { saved: boolean; tellMe: boolean };
type Props = Kept & {
  mentor: { id: string; name: string };
  /** Whether to offer a mail: nobody can book them now, the site sends mail, and this member wants it. */
  offersMail: boolean;
  /** What stands before these buttons. */
  children?: ReactNode;
};

/** Saves the mentor for the member who reads their page, or forgets them again, and asks for a mail once there are free times. */
export function SaveMentor({ mentor, saved, tellMe, offersMail, children }: Props) {
  const router = useRouter();
  const [now, setNow] = useState<Kept>({ saved, tellMe });
  const [busy, setBusy] = useState<"save" | "tell">();
  const [problem, setProblem] = useState<string>();

  async function send(what: "save" | "tell", next: Kept) {
    if (busy) return;
    setBusy(what);
    const got = await change(next.saved ? "PUT" : "DELETE", savedMentorApi(mentor.id), next.saved ? { tellMe: next.tellMe } : undefined);
    setBusy(undefined);
    setProblem(got.ok ? undefined : mentorRefused(got.why));
    if (!got.ok) return;
    setNow(next);
    // So that Back doesn't show this page as it was before.
    router.refresh();
  }
  const waits = now.saved && now.tellMe && offersMail;
  return (
    <Row>
      {children}
      {/* One button that changes its words, so the focus stays on it. */}
      <Button icon={now.saved ? undefined : "plus"} loading={busy === "save"} busyLabel={now.saved ? "Removing" : "Saving"} onClick={() => void send("save", { saved: !now.saved, tellMe: false })}>
        {now.saved ? "Remove from My learning" : "Save mentor"}
      </Button>
      {offersMail && (
        <Button loading={busy === "tell"} busyLabel="Saving" onClick={() => void send("tell", { saved: true, tellMe: !waits })}>
          {waits ? "Don't tell me" : "Tell me when there are free times"}
        </Button>
      )}
      <Answer bad={problem !== undefined}>
        {problem ??
          (now.saved && (
            <>
              {waits ? `You get a mail once ${mentor.name} has free times.` : "Saved."} <TextLink href="/my-learning">See My learning</TextLink>
            </>
          ))}
      </Answer>
    </Row>
  );
}
