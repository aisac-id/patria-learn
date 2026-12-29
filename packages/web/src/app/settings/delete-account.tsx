"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { ConfirmDialog } from "@patria/platform-kit/parts/confirm-dialog";
import { Section } from "@patria/platform-kit/parts/section";
import { Text } from "@patria/platform-kit/parts/text";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import { Fragment, useState } from "react";
import { change } from "@/change";
import { deleteWord } from "@/limits";
import { clearTab } from "@/sign-out";
import { signOut } from "../sign-in/actions";
import { aheadWords, deleteNo } from "./words";

type Props = {
  /** Whether they wrote courses that would go too. */
  writes: boolean;
  /** Sessions that are ahead, which nobody would hear about. */
  ahead: { sessions: number; group: number };
  /** Where they are cancelled. */
  cancelAt: { label: string; href: string }[];
};

export function DeleteAccount({ writes, ahead, cancelAt }: Props) {
  const [no, setNo] = useState<string>();

  async function remove() {
    const answer = await change("DELETE", "/api/account", { typed: deleteWord });
    if (!answer.ok) {
      setNo(deleteNo(answer.why));
      throw new Error(answer.why);
    }
    clearTab();
    // The sign-in is gone already. This only takes its cookie away, and without that nothing is wrong either.
    await signOut().catch(() => {});
    window.location.assign("/");
  }

  const waiting = aheadWords(ahead);
  return (
    <Section title="Delete your account">
      <Text>
        {writes
          ? "Everything of yours goes with it, at once and for good: your courses, for their readers too, your pictures and files, your sessions, your reviews, and everything you saved, asked and noted."
          : "Everything of yours goes with it, at once and for good: your sessions, your reviews, and everything you saved, asked and noted."}{" "}
        <TextLink href="/privacy">Copies stay in the backups</TextLink> for about 30 days.
      </Text>
      {waiting && (
        <Alert title={waiting}>
          Nobody hears about it when they go with your account. Cancel them first:{" "}
          {cancelAt.map(({ label, href }, at) => (
            <Fragment key={href}>
              {at > 0 && ", "}
              <TextLink href={href}>{label}</TextLink>
            </Fragment>
          ))}
          .
        </Alert>
      )}
      <ConfirmDialog
        trigger={{ label: "Delete my account", variant: "destructive" }}
        title="Delete your account?"
        description={`${waiting ? `${waiting} ` : ""}Everything of yours is deleted, and nobody can bring it back for you.`}
        confirmLabel="Delete for good"
        busyLabel="Deleting"
        tone="danger"
        typeFirst={deleteWord}
        errorMessage={no}
        onConfirm={remove}
      />
    </Section>
  );
}
