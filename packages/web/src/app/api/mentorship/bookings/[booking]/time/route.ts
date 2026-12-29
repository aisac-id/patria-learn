import { idFrom } from "../../../../../../address";
import { answer } from "../../../../../../server/api";
import { moveBooking } from "../../../../../../server/booking-moves";

type Props = { params: Promise<{ booking: string }> };

/** Moves a session to another free time: `{ startsAt, revision, save, by }`, and the `link` to the call from its mentor. */
export const PUT = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const booking = idFrom((await params).booking);
    return booking === undefined ? { ok: false, why: "gone" } : moveBooking(member, booking, input);
  });
