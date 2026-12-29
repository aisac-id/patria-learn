"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { Button, ButtonLink } from "@patria/platform-kit/parts/button";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { Input } from "@patria/platform-kit/parts/input";
import { Row } from "@patria/platform-kit/parts/row";
import { Select } from "@patria/platform-kit/parts/select";
import { Stack } from "@patria/platform-kit/parts/stack";
import { Text } from "@patria/platform-kit/parts/text";
import { Textarea } from "@patria/platform-kit/parts/textarea";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { groupSessionApi, groupSessionPath } from "@/address";
import { change } from "@/change";
import { focusSoon } from "@/focus";
import { lettersLeft as left, limits } from "@/limits";
import { newSave } from "@/saving";
import { dateAt, zoneName } from "@/time-zone";
import { findUnsaved, forgetUnsaved, keepUnsaved } from "@/unsaved";
import { lastDay, lengthChoices, none, planNo, problems, toInput, type Fields } from "../../group-sessions/words";

type Props = {
  memberId: string;
  /** The one to change. Without it, it is a new one. */
  session?: { id: number; revision: number };
  start: Fields;
  /** The mentor's. The day and the time are those of its clocks. */
  timeZone: string;
  courses: { id: number; title: string }[];
  topics: { id: number; name: string }[];
};

const order = ["title", "description", "date", "time", "seats", "link"] as const;
const idOf = (name: keyof Fields) => `group-session-${name}`;

/** A mentor plans a session for many, or changes one. What is typed stays in the tab until it is sent. */
export function SessionForm({ memberId, session, start, timeZone, courses, topics }: Props) {
  const router = useRouter();
  const path = session ? groupSessionApi(session.id) : "/api/group-sessions";
  const revision = session?.revision ?? 0;
  const [fields, setFields] = useState(start);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [leaving, startTransition] = useTransition();
  const [problem, setProblem] = useState<string>();
  const last = useRef<{ what: string; save: string }>(null);
  const sent = useRef(false);
  // Read after the first drawing, because the server doesn't know about it.
  useEffect(() => {
    const kept = findUnsaved<Fields>(memberId, path);
    if (kept?.revision === revision) setFields(kept.value);
  }, [memberId, path, revision]);
  // Two fields can change between two drawings: both were typed in before the page's script worked.
  const latest = useRef(fields);
  useLayoutEffect(() => {
    latest.current = fields;
  }, [fields]);
  function set(part: Partial<Fields>) {
    latest.current = { ...latest.current, ...part };
    setFields(latest.current);
    keepUnsaved(memberId, path, { value: latest.current, revision });
    setProblem(undefined);
  }
  const now = Date.now();
  const wrong = tried ? problems(fields, timeZone, now) : {};

  async function press() {
    setTried(true);
    const found = problems(fields, timeZone, Date.now());
    const first = order.find((name) => found[name]);
    if (first) return focusSoon(() => document.getElementById(idOf(first)));
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setProblem(undefined);
    const input = toInput(fields, timeZone);
    const what = JSON.stringify(input);
    // The same one again keeps its id, so an answer that got lost plans nothing twice.
    if (last.current?.what !== what) last.current = { what, save: newSave() };
    const got = await change<{ id?: number }>(session ? "PUT" : "POST", path, { ...input, revision, save: last.current.save, by: "hand" });
    sent.current = false;
    setBusy(false);
    if (!got.ok) return setProblem(planNo(got.why, session !== undefined));
    forgetUnsaved(memberId, path);
    startTransition(() => router.push(groupSessionPath({ id: session?.id ?? got.id!, title: fields.title })));
  }

  return (
    <Form onSubmit={() => void press()}>
      <Stack gap="md">
        <Field label="Title" id={idOf("title")} error={wrong.title} count={left(limits.groupTitle, fields.title)}>
          <Input value={fields.title} maxLength={limits.groupTitle} onValueChange={(title) => set({ title })} autoComplete="off" />
        </Field>
        <Field label="What is it about?" id={idOf("description")} help="And what to know or bring. Everyone reads this before they take a seat." error={wrong.description} count={left(limits.groupText, fields.description)}>
          <Textarea value={fields.description} maxLength={limits.groupText} rows={6} onValueChange={(description) => set({ description })} />
        </Field>
        <Text tone="muted">{`The day and the time are those of ${zoneName(timeZone)}, the time zone on your page. Everyone else sees them in their own.`}</Text>
        <Field label="Day" id={idOf("date")} error={wrong.date}>
          <Input type="date" value={fields.date} min={dateAt(timeZone, now)} max={lastDay(timeZone, now)} onValueChange={(date) => set({ date })} />
        </Field>
        <Field label="Starts at" id={idOf("time")} error={wrong.time}>
          <Input type="time" value={fields.time} onValueChange={(time) => set({ time })} />
        </Field>
        <Field label="How long?">
          <Select value={fields.minutes} options={lengthChoices} onValueChange={(minutes) => set({ minutes })} />
        </Field>
        <Field label="Seats" id={idOf("seats")} help="How many people can come, without you." error={wrong.seats}>
          <Input type="number" value={fields.seats} min={1} max={limits.groupSeats} onValueChange={(seats) => set({ seats })} />
        </Field>
        <Field label="Link to the call" id={idOf("link")} help="Google Meet, Zoom or another. Only who has a seat sees it." error={wrong.link}>
          <Input type="url" value={fields.link} maxLength={limits.link} onValueChange={(link) => set({ link })} autoComplete="off" />
        </Field>
        <Field label="Topic">
          <Select value={fields.topic} options={[{ value: none, label: "No topic" }, ...topics.map(({ id, name }) => ({ value: String(id), label: name }))]} onValueChange={(topic) => set({ topic })} />
        </Field>
        {courses.length > 0 && (
          <Field label="Is it about a course of yours?" help="Then it also shows on the page of that course.">
            <Select value={fields.course} options={[{ value: none, label: "No" }, ...courses.map(({ id, title }) => ({ value: String(id), label: title }))]} onValueChange={(course) => set({ course })} />
          </Field>
        )}
        {problem && <Alert tone="danger" title={problem} />}
        <Row>
          <Button type="submit" variant="primary" loading={busy || leaving} busyLabel={session ? "Saving" : "Planning"}>
            {session ? "Save" : "Plan it"}
          </Button>
          <ButtonLink href="/my-mentorship/group-sessions" variant="ghost">
            {session ? "Back without saving" : "Back"}
          </ButtonLink>
        </Row>
      </Stack>
    </Form>
  );
}
