"use client";

import { useSyncExternalStore } from "react";
import { knownZone } from "./time-zone";

/** It doesn't change while a page is open, or hardly ever. */
const never = () => () => {};
const ofBrowser = () => knownZone(Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");

/** The time zone of whoever looks at the page. The server can't know it, so until the page's script works it is `before`. */
export const useZone = (before: string) => useSyncExternalStore(never, ofBrowser, () => undefined) ?? before;
