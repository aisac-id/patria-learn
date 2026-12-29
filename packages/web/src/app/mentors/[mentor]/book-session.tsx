"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Row } from "@patria/platform-kit/parts/row";
import { Section } from "@patria/platform-kit/parts/section";
import { Select } from "@patria/platform-kit/parts/select";
import { SessionRows } from "@patria/platform-kit/parts/session-rows";
import { SlotPicker } from "@patria/platform-kit/parts/slot-picker";
import { Text } from "@patria/platform-kit/parts/text";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { calendarPath, mentorPath, mentorsPath, signInPath } from "@/address";
import { change } from "@/change";
import { focusSoon } from "@/focus";
import { lettersLeft, limits } from "@/limits";
import type { Asking } from "@/server/bookings";
import { zoneName } from "@/time-zone";
import { findUnsaved, forgetUnsaved, keepUnsaved } from "@/unsaved";
import { useZone } from "@/use-zone";
import { daysOf, sessionTime } from "./times";
import { bookingNo, missing, tooMany, type Why } from "./words";

export type BookSessionProps = {
  mentor: { id: string; name: string; open: boolean; timeZone: string; sessionMinutes: number };
  /** When a free time starts, as moments in order. */
  starts: number[];
  /** Only for someone who is signed in. */
  member?: { id: string } & Asking;
};

const purposeId = "session-purpose";
const sectionId = "book";
const sessionsId = "sessions";
const noCourse = "none";

/** What a member asked this mentor for before, and asking for another session. The times are those of whoever looks. */
export function BookSession({ mentor, starts, member }: BookSessionProps) {
  const zone = useZone(mentor.timeZone);
  const { sessions = [], full = false } = member ?? {};
  return (
    <>
      {sessions.length > 0 && (
        <Section
          id={sessionsId}
          title={`Your sessions with ${mentor.name}`}
          description={sessions.some(({ confirmed }) => !confirmed) ? `${mentor.name} confirms or declines what is pending. The answer shows here: we don't send mail about it.` : undefined}
          action={
            <TextLink alone href="/my-sessions">
              All my sessions
            </TextLink>
          }
        >
          <SessionRows
            label={`Your sessions with ${mentor.name}`}
            zone={zoneName(zone)}
            rows={sessions.map(({ id, startsAt, endsAt, purpose, confirmed, link }) => ({
              id,
              state: confirmed ? "confirmed" : "pending",
              person: { name: mentor.name },
              ...sessionTime(+startsAt, +endsAt, zone),
              purpose,
              callHref: link || undefined,
              calendarHref: confirmed ? calendarPath(id) : undefined,
            }))}
          />
        </Section>
      )}
      {mentor.open && (
        <Section id={sectionId} title="Book a session" description={`${mentor.sessionMinutes} minutes in a call. The time is held for you until ${mentor.name} confirms or declines.`}>
          {full ? (
            <Text>
              {tooMany} <TextLink href="/my-sessions">My sessions</TextLink> has them all.
            </Text>
          ) : <Asks key={member?.id} mentor={mentor} starts={starts} member={member} zone={zone} />}
        </Section>
      )}
    </>
  );
}

function Asks({ mentor, starts, member, zone }: BookSessionProps & { zone: string }) {
  const router = useRouter();
  /** Where the tab keeps what is typed until it is sent. */
  const path = mentorPath(mentor.id);
  const [slot, setSlot] = useState<string | null>(null);
  const [fields, setFields] = useState({ purpose: "", course: noCourse });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [problem, setProblem] = useState<string>();
  // The button shows it's busy a moment later than a second press can come.
  const sent = useRef(false);
  const memberId = member?.id;
  // Read after the first drawing, because the server doesn't know about it.
  useEffect(() => {
    const kept = memberId && findUnsaved<typeof fields>(memberId, path)?.value;
    if (kept) setFields(kept);
  }, [memberId, path]);

  function set(part: Partial<typeof fields>) {
    const next = { ...fields, ...part };
    setFields(next);
    setProblem(undefined);
    if (!memberId) return;
    if (next.purpose.trim()) keepUnsaved(memberId, path, { value: next, revision: 0 });
    else forgetUnsaved(memberId, path);
  }
  const picker = (
    <SlotPicker
      days={daysOf(starts, mentor.sessionMinutes, zone)}
      zone={zoneName(zone)}
      value={slot}
      onValueChange={(next) => {
        setSlot(next);
        setProblem(undefined);
      }}
      disabled={busy || refreshing}
      none={<ButtonLink href={mentorsPath({ open: true })}>See other mentors</ButtonLink>}
    />
  );
  if (!member || !memberId)
    return (
      <>
        {picker}
        {starts.length > 0 && (
          <Row>
            <ButtonLink href={signInPath(path)} variant="primary">
              Sign in to ask for a session
            </ButtonLink>
          </Row>
        )}
      </>
    );
  if (!starts.length) return picker;

  const errors = missing({ slot, purpose: fields.purpose });
  async function send() {
    setTried(true);
    if (!slot || errors.slot) return focusSoon(() => document.querySelector<HTMLElement>(`#${sectionId} [role=radio]`));
    if (errors.purpose) return focusSoon(() => document.getElementById(purposeId));
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setProblem(undefined);
    const start = Number(slot);
    const answer = await change("POST", "/api/mentorship/bookings", {
      mentor: mentor.id,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + mentor.sessionMinutes * 60_000).toISOString(),
      purpose: fields.purpose,
      course: fields.course === noCourse ? null : Number(fields.course),
    });
    sent.current = false;
    setBusy(false);
    if (answer.ok) {
      forgetUnsaved(memberId!, path);
      setFields({ purpose: "", course: noCourse });
      setSlot(null);
      setTried(false);
      focusSoon(() => document.querySelector<HTMLElement>(`#${sessionsId} h2`) ?? document.querySelector<HTMLElement>(`#${sectionId} h2`));
    } else {
      setProblem(bookingNo(answer.why, mentor.name));
      if (!outdated.includes(answer.why)) return;
      if (answer.why === "slot-taken") setSlot(null);
    }
    // The page then says that it was sent, or shows the times that are left.
    startTransition(() => router.refresh());
  }

  return (
    <Form onSubmit={() => void send()}>
      {picker}
      {tried && errors.slot && <Text tone="danger">{errors.slot}</Text>}
      {member.note && <Alert title="Before you ask">{member.note}</Alert>}
      <Field label="What would you like to talk about?" id={purposeId} help={`Only ${mentor.name} reads this.`} error={tried ? errors.purpose : undefined} count={lettersLeft(limits.purpose, fields.purpose)}>
        <Textarea value={fields.purpose} maxLength={limits.purpose} rows={4} onValueChange={(purpose) => set({ purpose })} />
      </Field>
      {member.courses.length > 0 && (
        <Field label="Is it about a course?">
          <Select
            value={member.courses.some(({ id }) => String(id) === fields.course) ? fields.course : noCourse}
            options={[{ value: noCourse, label: "No" }, ...member.courses.map(({ id, title }) => ({ value: String(id), label: title }))]}
            onValueChange={(course) => set({ course })}
          />
        </Field>
      )}
      {problem && <Alert tone="danger" title={problem} />}
      <Row>
        <Button type="submit" variant="primary" loading={busy || refreshing} busyLabel="Sending">
          Ask for this time
        </Button>
      </Row>
    </Form>
  );
}

/** After these the page shows something that isn't so any more. */
const outdated: Why[] = ["slot-taken", "closed", "too-many", "own-session"];
