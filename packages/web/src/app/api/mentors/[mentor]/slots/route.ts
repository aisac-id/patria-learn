import { z } from "zod";
import { refuse } from "../../../../../server/api";
import { mentorSlots } from "../../../../../server/availability";
import { whatWentWrong } from "../../../../../server/what-went-wrong";

type Props = { params: Promise<{ mentor: string }> };

const moment = z.iso
  .datetime({ offset: true })
  .transform((text) => new Date(text))
  .optional();
const window = z.object({ from: moment, to: moment });

/** The free times of a mentor, in UTC: `?from=` and `?to=` narrow them down. Everyone can ask. */
export async function GET(request: Request, { params }: Props) {
  try {
    const asked = window.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!asked.success) return refuse("invalid");
    const slots = await mentorSlots((await params).mentor, asked.data);
    return slots ? Response.json({ ok: true, slots }, { headers: { "Cache-Control": "no-store" } }) : refuse("gone");
  } catch (error) {
    console.error("The free times of a mentor failed:", whatWentWrong(error));
    return refuse("failed");
  }
}
