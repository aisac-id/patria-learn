import { saveSettings } from "../../../../server/account";
import { answer } from "../../../../server/api";

/** Saves what the member who asks sets for themselves. */
export const PUT = (request: Request) => answer(request, saveSettings);
