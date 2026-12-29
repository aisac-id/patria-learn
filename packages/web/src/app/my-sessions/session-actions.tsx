"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { useAnswer } from "@patria/platform-kit/parts/answer-line";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { ConfirmDialog } from "@patria/platform-kit/parts/confirm-dialog";
import { Dialog } from "@patria/platform-kit/parts/dialog";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Input } from "@patria/platform-kit/parts/input";
import { Row } from "@patria/platform-kit/parts/row";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useRef, useState } from "react";
import { bookingPath, movePath } from "@/address";
import { canBecome, type Side, type Step } from "@/booking-state";
import { lettersLeft, limits } from "@/limits";
import { newSave } from "@/saving";
import type { Booked, BookingChange } from "@/server/booking-states";
import { cleanText } from "@/text";
import { useChange } from "@/use-change";
import { webAddress } from "@/web-address";
import { changeNo, noLink, noReason, otherOf } from "./words";

type Props = {
  session: Booked;
  side: Side;
  /** Such as "Thursday, 14 January 2027, 19:00 to 19:30". */
  when: string;
  /** The mentor's usual link to the call. */
  link?: string;
  /** Whether this mentor can confirm now. */
  confirms?: boolean;
  now: Date;
};

/** What one of the two people can do with a session now. */
export function SessionActions(props: Props) {
  const { session, side, confirms, now } = props;
  const may = (step: Step) => canBecome(step, session, side, now);
  return (
    <>
      {confirms && may("confirmed") && <Answering {...props} to="confirmed" />}
      {session.shown && may("agreed") && <Agreeing {...props} />}
      {/* Without a page that others see, nobody can agree on a new time. */}
      {session.shown && may("moved") && (
        <ButtonLink href={movePath(session.id)} size="sm">
          Move
        </ButtonLink>
      )}
      {may("declined") && <Answering {...props} to="declined" />}
      {may("completed") && <Ending {...props} to="completed" />}
      {may("missed") && <Ending {...props} to="missed" />}
      {/* A mentor declines what waits for them. Both free the time. */}
      {!may("declined") && may("cancelled") && <Answering {...props} to="cancelled" />}
    </>
  );
}

const words = {
  confirmed: {
    label: "Confirm",
    busy: "Confirming",
    title: (name: string) => `Confirm the session with ${name}?`,
    then: (name: string) => `${name} then sees the link to the call, and can add the session to a calendar.`,
    field: "A note, if you like",
    help: "Such as what to prepare.",
    said: (name: string) => `You confirmed the session with ${name}.`,
  },
  declined: {
    label: "Decline",
    busy: "Declining",
    title: (name: string) => `Decline the session with ${name}?`,
    then: () => "The time is free for others at once. This can't be taken back.",
    field: "A note, if you like",
    help: "Such as another time that would work.",
    said: (name: string) => `You declined the session with ${name}.`,
  },
  cancelled: {
    label: "Cancel session",
    busy: "Cancelling",
    title: (name: string) => `Cancel the session with ${name}?`,
    then: () => "The time is free for others at once. This can't be taken back.",
    field: "Why?",
    help: "",
    said: (name: string) => `You cancelled the session with ${name}.`,
  },
};

/** A change without what tells one try from another. */
type Part<Change> = Change extends unknown ? Omit<Change, "revision" | "save" | "by"> : never;

/** Sends a change of this session. The same one pressed again keeps its id, so an answer that got lost does no harm. */
function useSessionChange({ id, revision }: Booked) {
  const { send, busy } = useChange();
  const last = useRef<{ what: string; save: string }>(null);
  return {
    busy,
    change: (part: Part<BookingChange>) => {
      const what = JSON.stringify(part);
      if (last.current?.what !== what) last.current = { what, save: newSave() };
      return send("PUT", bookingPath(id), { ...part, revision, save: last.current.save, by: "hand" });
    },
  };
}

/** A button that opens a dialog with room for a note, and for the link when it confirms. */
function Answering({ session, side, when, link: usual = "", to }: Props & { to: keyof typeof words }) {
  const { label, busy: busyLabel, title, then, field, help, said } = words[to];
  const { name } = otherOf(session, side);
  const { change, busy } = useSessionChange(session);
  const { say } = useAnswer();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [link, setLink] = useState(usual);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string>();
  const errors = { link: to === "confirmed" && !webAddress(link) ? noLink : undefined, text: to === "cancelled" && !cleanText(text) ? noReason : undefined };

  async function press() {
    setTried(true);
    if (errors.link || errors.text) return;
    setProblem(undefined);
    const got = await change(to === "confirmed" ? { to, link, note: text } : to === "declined" ? { to, note: text } : { to, reason: text });
    // The list is new by now, and the button that opened this may have left it.
    if (!got.ok && got.why !== "changed" && got.why !== "gone") return setProblem(changeNo(got.why));
    setOpen(false);
    say(got.ok ? { text: said(name) } : { text: changeNo(got.why), bad: true });
  }

  return (
    <Dialog trigger={{ label, variant: to === "confirmed" ? "primary" : "outline", size: "sm" }} title={title(name)} description={`${when}. ${then(name)}`} open={open} onOpenChange={setOpen} keepOnOutsideClick>
      <Form onSubmit={() => void press()}>
        {to === "confirmed" && (
          <Field label="Link to the call" help={`Google Meet, Zoom or another. Only ${name} sees it.`} error={tried ? errors.link : undefined}>
            <Input type="url" value={link} maxLength={limits.link} onValueChange={setLink} autoComplete="off" />
          </Field>
        )}
        <Field label={field} help={help || `${name} reads this.`} error={tried ? errors.text : undefined} count={lettersLeft(limits.sessionNote, text)}>
          <Textarea value={text} maxLength={limits.sessionNote} rows={3} onValueChange={setText} />
        </Field>
        {problem && <Alert tone="danger" title={problem} />}
        <Row>
          <Button type="submit" variant={to === "confirmed" ? "primary" : "destructive"} loading={busy} busyLabel={busyLabel}>
            {label}
          </Button>
        </Row>
      </Form>
    </Dialog>
  );
}

/** The student says yes to the time their mentor picked. */
function Agreeing({ session, side, when }: Props) {
  const { name } = otherOf(session, side);
  const { change } = useSessionChange(session);
  const { say } = useAnswer();
  const [problem, setProblem] = useState<string>();
  return (
    <ConfirmDialog
      trigger={{ label: "Say yes", variant: "primary", size: "sm" }}
      title={`Does the new time with ${name} suit you?`}
      description={`${when}. The session is confirmed then, and you see the link to the call.`}
      confirmLabel="Yes, it does"
      busyLabel="Confirming"
      errorMessage={problem}
      onConfirm={async () => {
        const got = await change({ to: "agreed" });
        if (got.ok) return say({ text: `The session with ${name} is confirmed.` });
        if (got.why === "changed" || got.why === "gone") return say({ text: changeNo(got.why), bad: true });
        setProblem(changeNo(got.why));
        throw new Error(got.why);
      }}
    />
  );
}

const ends = {
  completed: {
    label: "Mark as completed",
    title: (name: string) => `Did the session with ${name} take place?`,
    then: (name: string) => `${name} then sees it as completed too. This can't be taken back.`,
    yes: "Yes, it did",
    said: (name: string) => `The session with ${name} is completed.`,
  },
  missed: {
    label: "Mark as missed",
    title: (name: string) => `Did ${name} not come?`,
    then: (name: string) => `${name} then sees it as missed. Who misses ${limits.missedSessions} sessions in ${limits.missedWithinDays} days can't ask for new ones for ${limits.missedPauseDays} days. If it was a mistake, you can still mark it as completed.`,
    yes: "They didn't come",
    said: (name: string) => `The session with ${name} is marked as missed.`,
  },
};

/** The mentor says how a session ended. */
function Ending({ session, side, when, to }: Props & { to: keyof typeof ends }) {
  const { label, title, then, yes, said } = ends[to];
  const { name } = otherOf(session, side);
  const { change } = useSessionChange(session);
  const { say } = useAnswer();
  const [problem, setProblem] = useState<string>();
  return (
    <ConfirmDialog
      trigger={{ label, variant: "outline", size: "sm" }}
      title={title(name)}
      description={`${when}. ${then(name)}`}
      confirmLabel={yes}
      busyLabel="Marking"
      errorMessage={problem}
      onConfirm={async () => {
        const got = await change({ to });
        if (got.ok) return say({ text: said(name) });
        if (got.why === "changed" || got.why === "gone") return say({ text: changeNo(got.why), bad: true });
        setProblem(changeNo(got.why));
        throw new Error(got.why);
      }}
    />
  );
}
