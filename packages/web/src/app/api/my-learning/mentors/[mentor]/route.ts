import { answer } from "../../../../../server/api";
import { saveMentor, unsaveMentor } from "../../../../../server/saved-mentors";

type Props = { params: Promise<{ mentor: string }> };

/** Saves a mentor for the member who asks. `{ "tellMe": true }` also asks for a mail once there are free times. */
export const PUT = (request: Request, { params }: Props) => answer(request, async (member, input) => saveMentor(member, (await params).mentor, input));
/** Forgets that they saved them. */
export const DELETE = (request: Request, { params }: Props) => answer(request, async (member) => unsaveMentor(member, (await params).mentor));
