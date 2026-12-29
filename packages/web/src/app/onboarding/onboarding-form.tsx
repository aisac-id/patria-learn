"use client";

import { Alert } from "@patria/platform-kit/parts/alert";
import { Button } from "@patria/platform-kit/parts/button";
import { CheckGroup } from "@patria/platform-kit/parts/check-group";
import { Field } from "@patria/platform-kit/parts/field";
import { Form } from "@patria/platform-kit/parts/form";
import { RadioGroup } from "@patria/platform-kit/parts/radio-group";
import { Row } from "@patria/platform-kit/parts/row";
import { Select } from "@patria/platform-kit/parts/select";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { change } from "@/change";
import { limits } from "@/limits";
import { goesTo, onboardingNo, wishAt, wishes, type Wish } from "./words";

type Props = {
  /** Where they were going when they signed in. */
  to: string;
  zones: { value: string; label: string }[];
  topics: { id: number; name: string }[];
};

export function OnboardingForm({ to, zones, topics }: Props) {
  const router = useRouter();
  const [timeZone, setTimeZone] = useState<string>();
  const [wish, setWish] = useState<Wish>(() => wishAt(to));
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState<"answer" | "skip">();
  const [problem, setProblem] = useState<string>();
  // The button shows it's busy a moment later than a second press can come.
  const sent = useRef(false);
  // Only the browser knows the zone, so it comes after the first drawing.
  useEffect(() => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zones.some(({ value }) => value === here)) setTimeZone((now) => now ?? here);
  }, [zones]);

  async function send(how: "answer" | "skip") {
    if (sent.current) return;
    sent.current = true;
    setBusy(how);
    setProblem(undefined);
    const answer = await change("POST", "/api/onboarding", how === "skip" ? {} : { timeZone, topics: wish === "learn" ? picked.map(Number) : undefined });
    // It stays busy until the next page is there. In place of this one, so Back doesn't lead here again.
    if (answer.ok) return router.replace(how === "skip" ? to : goesTo(wish, to));
    sent.current = false;
    setBusy(undefined);
    setProblem(onboardingNo(answer.why));
  }

  return (
    <Form onSubmit={() => void send("answer")}>
      <Field label="Your time zone" help="For the times of your sessions with a mentor.">
        <Select placeholder="Choose the city closest to you" options={zones} value={timeZone ?? null} onValueChange={setTimeZone} />
      </Field>
      <Field label="What would you like to do?">
        <RadioGroup options={[...wishes]} value={wish} onValueChange={(value) => setWish(value as Wish)} />
      </Field>
      {wish === "learn" && topics.length > 0 && (
        <Field label="Topics you would like to learn about" help={`At most ${limits.interests}. Only you see them.`}>
          <CheckGroup options={topics.map(({ id, name }) => ({ value: String(id), label: name }))} value={picked} onValueChange={setPicked} most={limits.interests} />
        </Field>
      )}
      {problem && <Alert tone="danger" title={problem} />}
      <Row>
        <Button type="submit" variant="primary" loading={busy === "answer"} busyLabel="Saving">
          Go on
        </Button>
        <Button onClick={() => void send("skip")} loading={busy === "skip"} busyLabel="Skipping">
          Skip for now
        </Button>
      </Row>
    </Form>
  );
}
