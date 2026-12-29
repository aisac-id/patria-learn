import { answer } from "../../../../server/api";
import { saveHours } from "../../../../server/availability";

/** Saves the hours of the mentor who asks. */
export const PUT = (request: Request) => answer(request, saveHours);
