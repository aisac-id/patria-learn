"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Input } from "@patria/platform-kit/parts/input";
import { Row } from "@patria/platform-kit/parts/row";
import { SlotPicker } from "@patria/platform-kit/parts/slot-picker";
import { Text } from "@patria/platform-kit/parts/text";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { bookingTimePath } from "@/address";
import type { Side } from "@/booking-state";
import { change } from "@/change";
import { focusSoon } from "@/focus";
import { limits } from "@/limits";
import { newSave } from "@/saving";
import type { ToMove } from "@/server/booking-moves";
import { zoneName } from "@/time-zone";
import { useZone } from "@/use-zone";
import { webAddress } from "@/web-address";
import { daysOf, sessionTime } from "../../mentors/[mentor]/times";
import { noTime } from "../../mentors/[mentor]/words";
import { noLink } from "../../my-sessions/words";
import { listOf, moveNo, movesLeft } from "./words";

type Props = {
  by: Side;
  session: ToMove["session"];
  other: string;
  /** When it could start instead, as moments in order. */
  starts: number[];
  /** The mentor's time zone, until the page's script knows that of the browser. */
  zone: string;
  /** The link to the call, only for the mentor. */
  link?: string;
};

const linkId = "move-link";

/** Picks another time for a session, and goes back to the list with it. */
export function MoveSession({ by, session, other, starts, zone: before, link: usual }: Props) {
  const router = useRouter();
  const zone = useZone(before);
  const [picked, setSlot] = useState<string | null>(null);
  // The page may have been asked for again since, without that time.
  const slot = starts.includes(Number(picked)) ? picked : null;
  const [link, setLink] = useState(usual ?? "");
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [leaving, startTransition] = useTransition();
  const [problem, setProblem] = useState<string>();
  // The button shows it's busy a moment later than a second press can come. The same move keeps its id.
  const sent = useRef(false);
  const last = useRef<{ what: string; save: string }>(null);
  const busy = sending || leaving;
  const list = listOf(by);
  const { day, time } = sessionTime(+session.startsAt, +session.endsAt, zone);
  const wrongLink = by === "mentor" && !webAddress(link);
  const lastOne = movesLeft(session.left);

  async function send() {
    setTried(true);
    if (!slot) return focusSoon(() => document.querySelector<HTMLElement>("form [role=radio]"));
    if (wrongLink) return focusSoon(() => document.getElementById(linkId));
    if (sent.current) return;
    sent.current = true;
    setSending(true);
    setProblem(undefined);
    const part = { startsAt: new Date(Number(slot)).toISOString(), ...(by === "mentor" && { link }) };
    const what = JSON.stringify(part);
    if (last.current?.what !== what) last.current = { what, save: newSave() };
    const answer = await change("PUT", bookingTimePath(session.id), { ...part, revision: session.revision, save: last.current.save, by: "hand" });
    sent.current = false;
    setSending(false);
    if (answer.ok) return startTransition(() => router.push(list.href));
    setProblem(moveNo(answer.why));
    if (["slot-taken", "changed", "closed", "gone"].includes(answer.why)) startTransition(() => router.refresh());
  }

  return (
    <Form onSubmit={() => void send()}>
      <Text>
        Now it is on {day}, {time}.
      </Text>
      <SlotPicker
        days={daysOf(starts, (+session.endsAt - +session.startsAt) / 60_000, zone)}
        zone={zoneName(zone)}
        value={slot}
        onValueChange={(next) => {
          setSlot(next);
          setProblem(undefined);
        }}
        disabled={busy}
        none={<ButtonLink href={list.href}>{list.name}</ButtonLink>}
      />
      {starts.length > 0 && (
        <>
          {tried && !slot && <Text tone="danger">{noTime}</Text>}
          {by === "mentor" && (
            <Field label="Link to the call" id={linkId} help={`Google Meet, Zoom or another. ${other} sees it after saying yes.`} error={tried && wrongLink ? noLink : undefined}>
              <Input type="url" value={link} maxLength={limits.link} onValueChange={setLink} autoComplete="off" />
            </Field>
          )}
          {lastOne && <Text tone="muted">{lastOne}</Text>}
          {problem && <Alert tone="danger" title={problem} />}
          <Row>
            <Button type="submit" variant="primary" loading={busy} busyLabel="Moving">
              Move it to this time
            </Button>
            <ButtonLink href={list.href}>Leave it as it is</ButtonLink>
          </Row>
        </>
      )}
    </Form>
  );
}
