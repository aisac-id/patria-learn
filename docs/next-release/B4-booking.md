# B4. Booking a session

- **New:** on a mentor's page a member picks a free time, says what they would like to talk about, and asks. They can name one of the mentor's courses. The time is held for them from then on. Times show in the time zone of whoever looks, and the page always names it. A visitor sees the free times too, and signs in to ask.
- **New:** the page shows a student the sessions they have ahead with this mentor. A confirmed one has the link to the call, and a file for the calendar: `GET /api/mentorship/bookings/<id>/calendar.ics`. It holds no email address.
- **New:** a student has at most 3 sessions ahead, and never two at the same time.
- **Changed:** a mentor's free times leave out what is booked, with the pause around it. Everyone can see how long a mentor's sessions are, and every member what the mentor wants them to know before they ask.
- **Changed:** `/privacy` says what is kept about a session, and `ops forget-member` deletes someone's sessions, from both sides.
- **Database:** adds the table `mentorship_bookings`, and the extension `btree_gist`, which comes with Postgres. With it the database itself refuses two bookings of one mentor that overlap. Nothing is removed.
- **Goes online only together with B5:** until then a mentor can't see or answer a request.
- **For builders:** `createBooking` in `server/bookings.ts` locks the student, then the mentor, and works the free times out again. `calendarFile` in `calendar-file.ts` writes RFC 5545. `useZone` gives a page the browser's time zone. The quick tests load `btree_gist` into PGlite. When Postgres ends a change because it and another one waited for each other, `answer` in `server/api.ts` tries it once more. So who books a mentor whose account is being deleted reads that the mentor is gone.
