"use client";

import dynamic from "next/dynamic";

/** What a member can do with handed-in work. Its scripts only go to someone who is signed in: a visitor reads. */
export const HandIn = dynamic(() => import("./writing").then((file) => file.HandIn));
export const HandInAgain = dynamic(() => import("./writing").then((file) => file.HandInAgain));
export const TakeBack = dynamic(() => import("./writing").then((file) => file.TakeBack));
export const GiveFeedback = dynamic(() => import("./writing").then((file) => file.GiveFeedback));
