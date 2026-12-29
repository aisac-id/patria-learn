# 19. Booking a session

**Decision.** A mentor says when they have time, and a member asks for one of those times. The mentor confirms or declines. The database makes sure that two people can't have the same time. The video call, the calendar and the mail are the ones people already have: a link, an `.ics` file and any mail server.

**Why.** A session needs two people and one moment. What goes wrong is a time booked twice, a time read in the wrong time zone, and a request nobody answers. A calendar or video company would solve parts of it, but then the site needs its account and its terms. [Decision 1](001-standards-not-vendors.md)

Any member can book, a mentor too, but never with themselves. In a booking, "student" is the member who asked.

## The states of a booking

| State | Means | Who can bring it there | From |
|---|---|---|---|
| `pending` | Asked for or moved, and the time is held | The student, by booking. Either of the two, by moving it | `pending`, `confirmed`, before it starts |
| `confirmed` | It will happen. The student sees the link | The mentor, with the role and a page that isn't suspended. After the mentor moved it, the student | `pending`, before it starts |
| `declined` | The mentor can't or won't | The mentor, about a time the student picked | `pending`, before it starts |
| `cancelled` | Called off, with a reason | The mentor or the student | `pending`, before it starts. `confirmed`, before it ends |
| `completed` | It took place | The mentor | `confirmed`, after it started. Also one that was marked as missed |

- `declined`, `cancelled` and `completed` are the end: nothing leads out of them. Asking again is a new booking.
- `pending` and `confirmed` hold their time. Declining and cancelling free it at once.
- **"Not answered"** is what both read about a request that is still `pending` when its time starts. That is an end too: nobody can confirm, decline or cancel it any more, and it stops counting for the student's limit. It is worked out from the time, so it is no sixth state in the database, and no job has to run for it.
- **"Missed"** is what both read about a confirmed session at which the student didn't come. The mentor says so once it is over, and `no_show_at` keeps when. The state stays `confirmed`: a version of the site from before this still knows it, and only shows less. [Decision 6](006-releases-only-add.md)
- Every change carries the revision it started from, like a save of a course. [Decision 11](011-saving.md)
- Who may do what goes by the booking: its mentor and its student. For everyone else it doesn't exist, and the answer is 404.
- **Confirming asks for more,** because it shows the student the link to the call: the mentor still has the role, and their page isn't suspended. Otherwise a request that waits can only be declined or cancelled. The student reads that the mentor can't confirm it now, not why.

## Moving a session

Either of the two can move a session to another free time of the mentor, before it starts. It stays the same booking: its purpose, course and length, and its entry in a calendar, which goes by the revision.

- **Whoever didn't pick the time says yes to it.** A moved session is `pending` again, also one that was confirmed. When the student moved it, the mentor confirms or declines, as for a request. When the mentor moved it, the student says yes, and the mentor can only wait, move it again or cancel. `moved_by` says which of the two it is.
- **The old time is free at once,** and the new one is held. Holding both until there is a yes would take two times from everyone else for one session.
- **The new time is a free one in every way:** the mentor's hours, notice, pause and most in a day and in a week. Only the booking itself doesn't count against it. A mentor who is closed for new sessions can still be moved to, because it isn't a new one. While their page is suspended nothing can be moved.
- **The mentor gives the link when they move it,** because the student sees it as soon as they say yes.
- **At most 3 times for one session,** by both together. Otherwise one request could hold one time after another, and send a mail each time.
- The page leaves out the times at which the student has another session. The mentor isn't told that this is why.
- The server takes the locks of a new booking, in the same order, and then the booking itself.

## When a student doesn't come

A mentor gives their time for free, and nobody else can have a time that was held for someone who didn't come.

- **Who missed 2 sessions of the last 30 days can't ask for new ones for 7 days,** counted from when a mentor last said so. Once isn't enough: things come up. The numbers are in `limits.ts`.
- **What they have stays.** Their sessions ahead go on, and can still be confirmed, moved and cancelled. Only a new request is refused, by the server and not only by the page.
- **They read until when, and why, without a reproach.** On `/my-sessions` the session says that the mentor marked it as missed, and that the mentor can still change it.
- **A mentor can be mistaken.** They can mark a missed session as completed at any time, and then it doesn't count any more.
- **An admin can end it.** They see who can't ask, how many sessions it goes by and for how long, but not which sessions or with whom: those stay between their two people. What was missed until then doesn't count any more.
- Nobody else sees it: a mentor who is asked by a student doesn't read that the student missed sessions with others.

## Notes of the call

Once a session has started, its mentor can write down what the two talked about and what comes next. Both read it under the session, on `/my-sessions` and `/my-mentorship`.

- **Only the mentor writes.** Two people in one text need to see each other type, or one of them loses something. A student has notes of their own under each lesson, and can ask for another session.
- It is plain text, at most 5,000 letters, and part of the booking: the same two people, the same revision, gone with it. From a page that shows an older state nothing is saved, and what was typed stays in the tab.
- A session that the student missed has none. Its state stays as it is when notes are written.

## From a lesson to a session about it

Whoever is stuck on a lesson shouldn't have to explain which one. Under each lesson of a mentor who is open, a quiet line leads to their page with `?course=&lesson=`, and the request then is about that lesson. Both people see its name, with a link. The server checks again that readers see the lesson, and that this mentor wrote it. When it is deleted the booking stays, and says nothing about it any more.

## What students say about a session

Mentors get nothing for their time but thanks, and a new student wants to know what a mentor is like. So the student of a completed session can write one review of it, for everyone, on the mentor's page.

- **Words, no stars.** An average says little about three sessions, and turns people who help for free into a ranking. There are four things to click, all of them good, and room for 1,000 letters. What went wrong can be said in the text.
- **One for a session, and only once it is completed.** So nobody can write about a mentor they never talked to. It can't be changed afterwards: a mentor who read it shouldn't find something else there later. The form says so.
- **Everyone reads the name, the words and how long ago they were written.** Not when the session was, or its purpose: those stay between the two.
- **An admin can hide one, and show it again,** on `/admin/reviews`: an insult, something private, an advertisement. Its two people still see it, with a word that it is hidden, and the student can't write another one about that session. The mentor can't hide it, or only praise would be left.
- The page also says how many sessions a mentor completed. It says nothing about none.
- A review goes with its booking, so also with either of the two accounts.

## No time is booked twice

Two things hold it, because each alone has a gap:

1. **The server** locks two rows in one transaction, always in this order, and only then books:
   - **First the student's own row in `members`,** with `for no key update`. It holds what belongs to the student: at most 3 bookings, whoever the mentors are. `createCourse` keeps its limit of courses with a lock on the same row. A lock on the mentor alone can't do this, because two bookings with different mentors never wait for each other. `for update` would be too much: a booking points at both members, so two mentors who book each other at the same moment would block each other.
   - **Then the mentor's profile,** with `for update`. It holds what belongs to the mentor: the server works out the free times again, with the pause between two sessions, and never trusts a time because the browser sent it.
2. **The database** refuses two bookings of one mentor that hold their time and overlap, with an exclusion constraint. So a mistake in the server, or a second version running during a release, can't do it either.

**A student can't hold two sessions that overlap,** also not with two mentors: nobody can be in two calls at once. The server checks that under the first lock. It looks only at what the student booked. A mentor who books someone else during their own hours sees to that themselves.

The constraint needs `btree_gist`. It comes with Postgres, and the owner of a database may switch it on without being its administrator. A unique index would need nothing, but it only sees two sessions that start together, not one that starts in the middle of another.

## Time zones

- A moment is stored as a moment (`timestamptz`). Availability is stored as the mentor means it: "Monday, 19:00 to 21:00" with their time zone, by its IANA name such as `Asia/Jakarta`.
- So when the clocks change, Monday 19:00 stays 19:00 for the mentor. A time that doesn't exist that day gives no slot. One that comes twice gives the first.
- A page shows times in the zone of the browser that opens it, and always names that zone. Without the page's script it shows the mentor's zone, and says so.

## Which times are slots

- **In each range** the first slot starts where the range starts, and every next one a session and a pause later. With 30 minutes, a pause of 15 and "Monday, 19:00 to 21:00" that is 19:00, 19:45 and 20:30, and all three can be booked. The last session has to end inside the range, the pause after it doesn't.
- **A slot is free** when it is neither too soon nor too far ahead, and no booking that holds its time is closer to it than the pause. So a booking from before the mentor changed the length or the pause counts too.
- **A mentor can set the most sessions they take in a day and in a week.** Once a day or a week has that many, it has no free times. Days and weeks are those of the mentor's time zone, and a week goes from Monday to Sunday. `pending`, `confirmed` and `completed` count, so a session that took place this week does too. Declining and cancelling give the place back, and so does a request that nobody answered in time. The server checks it under the lock on the mentor's profile, with the rest.
- **What a mentor offers has a length of its own,** from 15 to 60 minutes, such as "Code review, 30 minutes". When a mentor offers anything, their page asks a student to pick it first, and shows the slots that are as long. The hours, the pause and the most in a day and in a week are the same for all of them. A request without one stays possible: that is a session of the mentor's usual length. So sessions from before there was anything to pick, and mentors who offer nothing in particular, need no rule of their own.
- **A range stays inside one day,** from 00:00 to 24:00 at most. Who has time from 22:00 to 01:00 gives two ranges, and no session lies across midnight.
- **How far ahead has to be longer than the shortest notice.** The page and the server refuse anything else, because then there would never be a slot.
- `server/slots.ts` works the slots out, from the weekly hours, the days that differ, and what is booked. It reads no clock and no database by itself, so every case can be tested.

## The link, the calendar and the mail

- **The link to the call** is any address that `safeLink` allows. The site makes no calls itself. Only the student and the mentor see it, and the student only once it is confirmed.
- **The calendar file** follows RFC 5545, so every calendar opens it. Only a confirmed booking has one, and any other answers 404: the file holds the link, which a student may not see before that. It holds the time, the names, the purpose and the link. It holds no email address, so it has no organiser or guest list: calendars know those by their address.
- **Mail** goes through any SMTP server, by settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. Without them the site works the same and sends nothing, so a page never says that a mail was sent. A mail goes out after the booking is stored. When it fails, the booking stands, and the server notes that it failed, without an address or a word of the booking.
- **Reminders** go to both, a day and an hour before a confirmed session. A timer on the server asks for them every 10 minutes, with `ops send-reminders`. The booking is marked before its mails go out, so nobody is reminded twice, and a mail that the server refuses at that moment is lost. A mail server that is away altogether is noticed before anything is marked, and the next run does it. Who confirmed less than a day before gets only the later one, because they have just had a mail. A session that moves is reminded of again.
- **Free times again.** A member can ask on the page of a mentor who has none to hear about new ones. The same timer looks every 10 minutes who can be booked now, so it doesn't matter why: the mentor opened, gave more hours, or a session was cancelled. One wish gives one mail, and the same mentor at most one in 7 days, however often they open and close. The mentor doesn't learn who waits.
- **A member can turn all of it off** in `/settings`. A session they aren't reminded of still counts as reminded, so turning it on again sends nothing old.

## When a mentor can be booked

A mentor's page exists from the first time they save it. Before that they aren't in `/mentors`, and the address of their page answers 404. Three things stop new bookings at once, and leave confirmed sessions as they are:

| What | The page | A request that waits |
|---|---|---|
| The mentor closes for new sessions | Stays, and says so | Can still be confirmed |
| An admin suspends the page | Gone for everyone else, with the answer of a page that never existed | Can only be declined or cancelled |
| An admin takes the role away. [Decision 18](018-roles-student-mentor-admin.md) | Gone, in the same way | Can only be declined or cancelled |

When it is lifted again, the page is back as it was.

## What is kept about people

| Kept | Who sees it | Until |
|---|---|---|
| A mentor's page: headline, about, languages, topics, time zone, whether they are open | Everyone, while the mentor has the role and the page isn't suspended | The mentor changes it, or their account is deleted |
| A mentor's usual link to the call, and their note for students | The link: students with a confirmed booking. The note: everyone who can book | The mentor changes it, or their account is deleted |
| What a mentor offers | Everyone, what students can pick. Members, what to write or bring for it. Only the mentor, the rest | The mentor deletes it, or their account is deleted |
| What a student said about a session | Everyone, on the mentor's page. While an admin hides it, only the two and the admins | One of the two accounts is deleted |
| Availability | Everyone sees the free times. Only the mentor sees the hours behind them | The mentor changes it, or their account is deleted |
| A booking: who, when, purpose, course, lesson, state, link, note, reason and notes of the call, who moved it from when, and whether the student missed it | Its student and its mentor. Not admins | One of the two accounts is deleted |
| What a student says about themselves: what they do, what they want to reach, their pages elsewhere | They, and a mentor they asked for a session, next to it, unless it was declined or cancelled. Not admins | The student changes it, or their account is deleted |
| Which mentors a member saved, and whether they wait for free times | Only they. Not the mentor, not admins | They remove it, or one of the two accounts is deleted |
| That a member can't ask for sessions now, and how many they missed | That member and the admins | It ends after 7 days |
| The email address | Nobody. The site itself writes to it when mail is set up | The account is deleted |

- A mentor's page and card show the letters of their name, not their Google picture. `/privacy` promises that only the member sees that one, and every visitor's browser would ask Google for it.
- An address where a free time isn't shown says that the mentor can't then, not why.
- `/privacy` says all this from the version on that has it, and names the mail server as someone else who handles it.
- `ops forget-member` deletes a member's page, availability and bookings, from both sides. So a session is also gone for the other person. A mail that was sent can't be taken back, and copies stay in the backups for about 30 days.
- A member can do that themselves in `/settings`. The page says first how many sessions are ahead, and where to cancel them: nobody hears about the ones that go with an account. Someone who starts again with a new account also starts without the sessions they missed.

## Limits

They move into `packages/web/src/limits.ts` with the feature that uses them. A mentor sets the ones with a range.

| Limit | Number |
|---|---|
| Headline | 120 letters |
| About a mentor | 2,000 letters |
| Note for students before they book | 500 letters |
| Purpose of a session | 1,000 letters |
| Note of a mentor, reason for cancelling or declining | 500 letters |
| Notes of the call | 5,000 letters |
| Review of a session | 1,000 letters |
| Link to the call | 500 letters |
| Languages, topics of one mentor | 5 each |
| Length of a session | 30, 45 or 60 minutes. 30 to start with |
| Pause between two sessions | 0 to 60 minutes. 15 to start with |
| Shortest notice | 1 hour to 7 days. 24 hours to start with |
| How far ahead | 1 to 90 days, and longer than the shortest notice. 30 to start with |
| Things a mentor offers | 8, of 15, 30, 45 or 60 minutes. The name 60 letters, the rest 300 each |
| Most sessions in a day, in a week | 1 to 10, 1 to 30. As many as fit to start with |
| Weekly hours of one mentor | 28 ranges |
| Days that differ | 100 |
| Bookings of one student that hold a time and lie ahead | 3 |
| Moves of one session | 3 |
| Missed sessions after which a student has to wait | 2 of the last 30 days, for 7 days |

**The price.** A mentor who never answers holds a time until it passes. A mail to a mentor who hasn't answered would help. Nobody has asked for it yet: the reminders are only for sessions that are confirmed.
