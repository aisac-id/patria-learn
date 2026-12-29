/** What fits. The forms and the server both read this, so they never disagree. */
export const limits = {
  /** Letters, for a course, a chapter and a lesson. */
  title: 120,
  description: 500,
  topic: 40,
  /** The line under a lesson's picture. */
  caption: 500,
  coursesPerMember: 50,
  chaptersPerCourse: 30,
  lessonsPerCourse: 100,
  /** A lesson's text as it is stored, in bytes. */
  lessonBytes: 200_000,
  /** Blocks inside blocks. The page itself stops at 100. */
  lessonDepth: 50,
  imageBytes: 10_000_000,
  imagePixels: 40_000_000,
  /** Larger pictures are made this wide. */
  imageWidth: 1600,
  /** A file readers download from a lesson. */
  fileBytes: 20_000_000,
  /** What a member writes when they ask to become a mentor, and a mentor on their page. */
  headline: 120,
  bio: 2000,
  expertise: 500,
  link: 500,
  /** On a mentor's page. */
  languages: 5,
  language: 40,
  topicsOfMentor: 5,
  bookingNote: 500,
  /** A mentor's hours: times in a week, and days that differ from it. */
  hoursPerWeek: 28,
  daysThatDiffer: 100,
  /** The most a mentor can set, for the pause between two sessions, the shortest notice and how far ahead. */
  pauseMinutes: 60,
  noticeHours: 168,
  daysAhead: 90,
  /** The most a mentor can set for their sessions in a day and in a week. Without either, as many as fit. */
  sessionsPerDay: 10,
  sessionsPerWeek: 30,
  /** What a mentor offers, such as "Code review": how many, and the letters of each. */
  sessionTypes: 8,
  typeTitle: 60,
  typeText: 300,
  /** What a student writes when they ask for a session, and how many of theirs may lie ahead. */
  purpose: 1000,
  bookingsAhead: 3,
  /** How often one session can be moved to another time, by its two people together. */
  sessionMoves: 3,
  /** Who missed this many sessions of these last days can't ask for new ones for a while. In days, from the last time a mentor said so. */
  missedSessions: 2,
  missedWithinDays: 30,
  missedPauseDays: 7,
  /** How many requests of one student to one mentor go out by mail in a day. Asking and cancelling again and again would fill an inbox. */
  requestsMailedPerDay: 5,
  /** What a mentor writes with an answer, and either of the two when they cancel. */
  sessionNote: 500,
  /** What a mentor writes down after the call, for both. */
  sessionNotes: 5000,
  /** A session for many: its texts, its seats, how far ahead it can be, and how many one mentor can have ahead. */
  groupTitle: 100,
  groupText: 2000,
  groupSeats: 500,
  groupDaysAhead: 180,
  groupSessionsAhead: 20,
  /** How often its time or link can change once someone has a seat. Each time all of them get a mail. */
  groupMoves: 5,
  savedMentors: 50,
  /** Days between two mails to one member that the same mentor has free times. */
  openingsQuietDays: 7,
  /** What a reader asks under a lesson, and what its author answers. Plain text, for everyone. */
  question: 1000,
  questionAnswer: 3000,
  /** The questions of one member: in a day, and those that wait for an answer in one course. */
  questionsPerDay: 10,
  questionsWaiting: 3,
  /** Something small to build, for readers of a course. */
  assignmentsPerCourse: 20,
  assignmentTitle: 100,
  assignmentText: 5000,
  /** What a student says about work they hand in, and what its mentor says about it. */
  workNotes: 1000,
  workFeedback: 3000,
  /** What a student writes about a session, for everyone. */
  review: 1000,
  /** Topics a member wants to learn about. */
  interests: 5,
  /** What they say about themselves as a student. */
  roleNow: 100,
  goals: 1000,
  /** What a member writes for themselves under a lesson. */
  note: 5000,
  /** What an admin writes with the answer. */
  adminNote: 500,
  /** A member's pictures and files together. */
  imageBytesPerMember: 100_000_000,
} as const;

/** How long a session can be, in minutes. */
export const sessionLengths = [30, 45, 60] as const;
/** And one of the things a mentor offers. */
export const typeLengths = [15, ...sessionLengths] as const;

/** Under a field, once it's nearly full. */
export const lettersLeft = (most: number, text: string) => (most - text.length <= most / 10 ? `${most - text.length} ${most - text.length === 1 ? "letter" : "letters"} left` : undefined);

/** How long a session for many can be, in minutes. */
export const groupLengths = [30, 45, 60, 90, 120, 180] as const;

/** What someone types before their account is deleted. */
export const deleteWord = "delete";
