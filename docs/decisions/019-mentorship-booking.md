# 19. Booking a session

**Decision.** A mentor says when they have time, and a member asks for one of those times. The mentor confirms or declines. The database makes sure that two people can't have the same time. The video call, the calendar and the mail are the ones people already have: a link, an `.ics` file and any mail server.

**Why.** A session needs two people and one moment. What goes wrong is a time booked twice, a time read in the wrong time zone, and a request nobody answers. A calendar or video company would solve parts of it, but then the site needs its account and its terms. [Decision 1](001-standards-not-vendors.md)

Any member can book, a mentor too, but never with themselves. In a booking, "student" is the member who asked.

## The states of a booking

| State | Means | Who can bring it there | From |
|---|---|---|---|
| `pending` | Asked for, and the time is held | The student, by booking | |
| `confirmed` | It will happen. The student sees the link | The mentor | `pending`, before it starts |
| `declined` | The mentor can't or won't | The mentor | `pending` |
| `cancelled` | Called off, with a reason | The mentor or the student | `pending`, `confirmed`, before it ends |
| `completed` | It took place | The mentor | `confirmed`, after it started |

- `declined`, `cancelled` and `completed` are the end: nothing leads out of them. Asking again is a new booking.
- `pending` and `confirmed` hold their time. Declining and cancelling free it at once.
- **A request nobody answered before it starts** can't be confirmed any more. It stops counting for the student's limit, and both see that it wasn't answered. That is worked out from the time, so no job has to run for it.
- Every change carries the revision it started from, like a save of a course. [Decision 11](011-saving.md)
- Who may do what goes by the booking: its mentor and its student. For everyone else it doesn't exist, and the answer is 404.

## No time is booked twice

Two things hold it, because each alone has a gap:

1. **The server** takes the mentor's profile for itself first (`for update`), works out the free times again, and only then books. It never trusts a time because the browser sent it. This also keeps the pause between two sessions.
2. **The database** refuses two bookings of one mentor that hold their time and overlap, with an exclusion constraint. So a mistake in the server, or a second version running during a release, can't do it either.

The constraint needs `btree_gist`. It comes with Postgres, and the owner of a database may switch it on without being its administrator. A unique index would need nothing, but it only sees two sessions that start together, not one that starts in the middle of another.

## Time zones

- A moment is stored as a moment (`timestamptz`). Availability is stored as the mentor means it: "Monday, 19:00 to 21:00" with their time zone, by its IANA name such as `Asia/Jakarta`.
- So when the clocks change, Monday 19:00 stays 19:00 for the mentor. A time that doesn't exist that day gives no slot. One that comes twice gives the first.
- A page shows times in the zone of the browser that opens it, and always names that zone. Without the page's script it shows the mentor's zone, and says so.
- `server/slots.ts` works the slots out, from the weekly hours, the days that differ, and what is booked. It reads no clock and no database by itself, so every case can be tested.

## The link, the calendar and the mail

- **The link to the call** is any address that `safeLink` allows. The site makes no calls itself. Only the student and the mentor see it, and the student only once it is confirmed.
- **The calendar file** follows RFC 5545, so every calendar opens it. It holds the time, the names, the purpose and the link. It holds no email address, so it has no organiser or guest list: calendars know those by their address.
- **Mail** goes through any SMTP server, by settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. Without them the site works the same and sends nothing, so a page never says that a mail was sent. A mail goes out after the booking is stored. When it fails, the booking stands, and the server notes that it failed, without an address or a word of the booking.

## Suspended or closed

A mentor can close for new sessions, and an admin can suspend a mentor's page. Both stop new bookings at once. A suspended page is gone for everyone else, with the answer of a page that never existed. Sessions that are already booked stay in both cases.

## What is kept about people

| Kept | Who sees it |
|---|---|
| A mentor's page: headline, about, languages, topics, time zone, whether they are open | Everyone |
| A mentor's usual link to the call, and their note for students | The link: students with a confirmed booking. The note: everyone who can book |
| Availability | Everyone sees the free times. Only the mentor sees the hours behind them |
| A booking: who, when, purpose, course, state, link, note and reason | Its student and its mentor. Not admins |
| The email address | Nobody. The site itself writes to it when mail is set up |

- A mentor's page and card show the letters of their name, not their Google picture. `/privacy` promises that only the member sees that one, and every visitor's browser would ask Google for it.
- An address where a free time isn't shown says that the mentor can't then, not why.
- `/privacy` says all this from the version on that has it, and names the mail server as someone else who handles it.
- `ops forget-member` deletes a member's page, availability and bookings, from both sides. So a session is also gone for the other person. A cancelled mail can't be taken back, and copies stay in the backups for about 30 days.

## Limits

They move into `packages/web/src/limits.ts` with the feature that uses them. A mentor sets the ones with a range.

| Limit | Number |
|---|---|
| Headline | 120 letters |
| About a mentor | 2,000 letters |
| Note for students before they book | 500 letters |
| Purpose of a session | 1,000 letters |
| Note of a mentor, reason for cancelling or declining | 500 letters |
| Link to the call | 500 letters |
| Languages, topics of one mentor | 5 each |
| Length of a session | 30, 45 or 60 minutes. 30 to start with |
| Pause between two sessions | 0 to 60 minutes. 15 to start with |
| Shortest notice | 1 hour to 7 days. 24 hours to start with |
| How far ahead | 1 to 90 days. 30 to start with |
| Weekly hours of one mentor | 28 ranges |
| Days that differ | 100 |
| Bookings of one student that hold a time and lie ahead | 3 |

**The price.** A mentor who never answers holds a time until it passes. Reminders come later, with B8 in [progress.md](../progress.md).
