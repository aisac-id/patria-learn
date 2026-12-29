"use client";

import dynamic from "next/dynamic";

/** What a member can do with questions. Its scripts only go to someone who is signed in: a visitor reads. */
export const AskQuestion = dynamic(() => import("./writing").then((file) => file.AskQuestion));
export const AnswerQuestion = dynamic(() => import("./writing").then((file) => file.AnswerQuestion));
export const QuestionButton = dynamic(() => import("./writing").then((file) => file.QuestionButton));
