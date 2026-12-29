import { answer } from "../../../../server/api";
import { createBooking } from "../../../../server/bookings";

/** Asks a mentor for a session: `{ mentor, startsAt, endsAt, purpose, course }`. */
export const POST = (request: Request) => answer(request, createBooking);
