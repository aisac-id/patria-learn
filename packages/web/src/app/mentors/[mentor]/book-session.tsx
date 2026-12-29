"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { RadioGroup } from "@patria/platform-kit/parts/radio-group";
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
import { askAboutPath, calendarPath, mentorPath, mentorsPath, signInPath } from "@/address";
import { change } from "@/change";
import { focusSoon } from "@/focus";
import { lettersLeft, limits } from "@/limits";
import type { Asking } from "@/server/bookings";
import type { LessonBy } from "@/server/courses";
import type { Offered } from "@/server/session-types";
import type { WorkToTalkAbout } from "@/server/work";
import { zoneName } from "@/time-zone";
import { findUnsaved, forgetUnsaved, keepUnsaved } from "@/unsaved";
import { useZone } from "@/use-zone";
import { purposeWith } from "../../work/words";
import { daysOf, momentSaid, sessionTime } from "./times";
import { bookingNo, missing, noType, paused, tooMany, waitingFor, type Why } from "./words";

export type BookSessionProps = {
  mentor: { id: string; name: string; open: boolean; timeZone: string; sessionMinutes: number; /** What they offer. Without any, a session has their usual length. */ types: Offered[] };
  /** When a free time starts, as moments in order, by how long the session is. */
  starts: Record<number, number[]>;
  /** The lesson they came from, to talk about. */
  about?: LessonBy;
  /** What they handed in for an assignment of this mentor, to talk about. */
  work?: WorkToTalkAbout;
  /** Only for someone who is signed in. */
  member?: { id: string } & Asking;
};

const purposeId = "session-purpose";
const typeId = "session-type";
const sectionId = "book";
const sessionsId = "sessions";
const noCourse = "none";
const thisLesson = "lesson";

/** What a member asked this mentor for before, and asking for another session. The times are those of whoever looks. */
export function BookSession({ mentor, starts, about, work, member }: BookSessionProps) {
  const zone = useZone(mentor.timeZone);
  const { sessions = [], full = false, pausedUntil } = member ?? {};
  return (
    <>
      {sessions.length > 0 && (
        <Section
          id={sessionsId}
          title={`Your sessions with ${mentor.name}`}
          description={waitingFor(mentor.name, sessions)}
          action={
            <TextLink alone href="/my-sessions">
              All my sessions
            </TextLink>
          }
        >
          <SessionRows
            label={`Your sessions with ${mentor.name}`}
            zone={zoneName(zone)}
            rows={sessions.map(({ id, startsAt, endsAt, kind, purpose, confirmed, link }) => ({
              id,
              state: confirmed ? "confirmed" : "pending",
              person: { name: mentor.name },
              ...sessionTime(+startsAt, +endsAt, zone),
              kind: kind ?? undefined,
              purpose,
              callHref: link || undefined,
              calendarHref: confirmed ? calendarPath(id) : undefined,
            }))}
          />
        </Section>
      )}
      {mentor.open && (
        <Section id={sectionId} title="Book a session" description={`${mentor.types.length ? "In a call" : `${mentor.sessionMinutes} minutes in a call`}. The time is held for you until ${mentor.name} confirms or declines.`}>
          {full || pausedUntil ? (
            <Text>
              {pausedUntil ? paused(momentSaid(+pausedUntil, zone)) : tooMany} <TextLink href="/my-sessions">My sessions</TextLink> has them all.
            </Text>
          ) : (
            <Asks key={member?.id} mentor={mentor} starts={starts} about={about} work={work} member={member} zone={zone} />
          )}
        </Section>
      )}
    </>
  );
}

function Asks({ mentor, starts, about, work, member, zone }: BookSessionProps & { zone: string }) {
  const router = useRouter();
  /** Where the tab keeps what is typed until it is sent. */
  const path = mentorPath(mentor.id);
  const [slot, setSlot] = useState<string | null>(null);
  const [fields, setFields] = useState({ purpose: work ? purposeWith(work, "", limits.purpose) : "", course: about ? thisLesson : work ? String(work.course) : noCourse, type: "" });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [problem, setProblem] = useState<string>();
  // The button shows it's busy a moment later than a second press can come.
  const sent = useRef(false);
  const memberId = member?.id;
  const fromLesson = about !== undefined;
  const fromWork = useRef(work);
  // Read after the first drawing, because the server doesn't know about it.
  useEffect(() => {
    const kept = memberId && findUnsaved<typeof fields>(memberId, path)?.value;
    if (!kept) return;
    // The lesson or the work they come from now says more than what they picked before.
    const { title, link, course } = fromWork.current ?? {};
    setFields(fromLesson ? { ...kept, course: thisLesson } : title && link ? { ...kept, course: String(course), purpose: purposeWith({ title, link }, kept.purpose, limits.purpose) } : kept);
  }, [memberId, path, fromLesson]);

  function set(part: Partial<typeof fields>) {
    const next = { ...fields, ...part };
    setFields(next);
    setProblem(undefined);
    if (!memberId) return;
    if (next.purpose.trim()) keepUnsaved(memberId, path, { value: next, revision: 0 });
    else forgetUnsaved(memberId, path);
  }
  const { types } = mentor;
  const type = types.length === 1 ? types[0] : types.find(({ id }) => String(id) === fields.type);
  const minutes = type?.minutes ?? mentor.sessionMinutes;
  const times = starts[minutes] ?? [];
  const some = Object.values(starts).some((all) => all.length);
  function pick(next: string) {
    set({ type: next });
    // A time stays picked when it is free for the other length too.
    if (!starts[types.find(({ id }) => String(id) === next)!.minutes]?.includes(Number(slot))) setSlot(null);
  }
  const offer = types.length > 0 && some && (
    <Field label="What would you like?" id={typeId} error={tried && !type ? noType : undefined}>
      <RadioGroup options={types.map(({ id, title, minutes: long, description }) => ({ value: String(id), label: `${title}, ${long} minutes`, hint: description || undefined }))} value={type ? String(type.id) : ""} onValueChange={pick} disabled={busy || refreshing} />
    </Field>
  );
  const picker = types.length > 0 && some && !type ? (
    <Text tone="muted">Then you see the times that are free for it.</Text>
  ) : (
    <SlotPicker
      days={daysOf(times, minutes, zone)}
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
        {offer}
        {picker}
        {some && (
          <Row>
            <ButtonLink href={signInPath(about ? askAboutPath(mentor.id, { course: about.course.id, lesson: about.id }) : path)} variant="primary">
              Sign in to ask for a session
            </ButtonLink>
          </Row>
        )}
      </>
    );
  if (!some) return picker;

  const courses = [
    ...(about ? [{ value: thisLesson, label: `The lesson “${about.title}”`, course: about.course.id, lesson: about.id }] : []),
    ...member.courses.map(({ id, title }) => ({ value: String(id), label: title, course: id, lesson: null })),
  ];
  const picked = courses.find(({ value }) => value === fields.course);
  const errors = missing({ picks: types.length > 0, type, slot, purpose: fields.purpose });
  async function send() {
    setTried(true);
    if (errors.type) return focusSoon(() => document.querySelector<HTMLElement>(`#${typeId} [role=radio]`));
    if (!slot || errors.slot) return focusSoon(() => [...document.querySelectorAll<HTMLElement>(`#${sectionId} [role=radio]`)].find((radio) => !radio.closest(`#${typeId}`)));
    if (errors.purpose) return focusSoon(() => document.getElementById(purposeId));
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setProblem(undefined);
    const start = Number(slot);
    const answer = await change("POST", "/api/mentorship/bookings", {
      mentor: mentor.id,
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + minutes * 60_000).toISOString(),
      purpose: fields.purpose,
      course: picked?.course ?? null,
      lesson: picked?.lesson ?? null,
      type: type?.id ?? null,
    });
    sent.current = false;
    setBusy(false);
    if (answer.ok) {
      forgetUnsaved(memberId!, path);
      setFields({ purpose: "", course: noCourse, type: "" });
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
      {offer}
      {picker}
      {tried && !errors.type && errors.slot && <Text tone="danger">{errors.slot}</Text>}
      {member.note && <Alert title="Before you ask">{member.note}</Alert>}
      {type?.intake && <Alert title={`For “${type.title}”`}>{type.intake}</Alert>}
      <Field label="What would you like to talk about?" id={purposeId} help={`Only ${mentor.name} reads this.`} error={tried ? errors.purpose : undefined} count={lettersLeft(limits.purpose, fields.purpose)}>
        <Textarea value={fields.purpose} maxLength={limits.purpose} rows={4} onValueChange={(purpose) => set({ purpose })} />
      </Field>
      <Text tone="muted" size="sm">
        {`${mentor.name} also sees what you say about yourself in your `}
        <TextLink href="/settings">settings</TextLink>, if you wrote something there.
      </Text>
      {courses.length > 0 && (
        <Field label="Is it about a course?">
          <Select
            value={picked?.value ?? noCourse}
            options={[{ value: noCourse, label: "No" }, ...courses.map(({ value, label }) => ({ value, label }))]}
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
const outdated: Why[] = ["slot-taken", "type-gone", "closed", "too-many", "paused", "own-session"];
