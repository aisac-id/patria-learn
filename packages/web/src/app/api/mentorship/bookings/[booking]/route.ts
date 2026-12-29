import { idFrom } from "../../../../../address";
import { answer } from "../../../../../server/api";
import { changeBooking } from "../../../../../server/booking-states";

type Props = { params: Promise<{ booking: string }> };

/** Confirms, declines, cancels or completes a session: `{ to, revision, save, by }`, and `link` and `note`, `note`, or `reason`. */
export const PUT = (request: Request, { params }: Props) =>
  answer(request, async (member, input) => {
    const booking = idFrom((await params).booking);
    return booking === undefined ? { ok: false, why: "gone" } : changeBooking(member, booking, input);
  });
