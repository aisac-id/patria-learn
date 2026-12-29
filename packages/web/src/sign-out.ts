/**
 * How the account menu and the page it sits above talk, without knowing each other. Both are events on the window.
 *
 * `signingOut` is sent before anyone is signed out. A page that has something to lose calls `preventDefault`, and calls
 * `goOn` once the text is saved or the member has said it may go. `asked`: they were told that changes are thrown away;
 * otherwise the menu still asks about what this tab keeps from other pages. `signedOut` is sent when it has happened: what the page
 * still holds is thrown away, so the browser needn't ask about it.
 */
export const signingOut = "patria:signing-out";
export const signedOut = "patria:signed-out";
export type SigningOut = CustomEvent<{ goOn: (asked?: boolean) => void }>;

/** After someone was signed out: what the page and this tab still keep isn't for the next person. */
export function clearTab() {
  dispatchEvent(new CustomEvent(signedOut));
  // Text that wasn't saved yet is kept in this tab.
  for (const key of Object.keys(sessionStorage)) if (key.startsWith("patria:")) sessionStorage.removeItem(key);
}
