# B3. A mentor's hours

- **New:** on "My hours", next to their page, a mentor says when they have time: the hours of each weekday in their own time zone, days off and days with other hours, the pause between two sessions, the shortest notice and how far ahead someone can ask.
- **New:** `GET /api/mentors/<id>/slots?from=&to=` gives everyone the free times that come out of it, in UTC. A closed mentor has none. Nothing on the site shows them yet: that comes with booking.
- **Changed:** `/privacy` says what is kept about a mentor's hours, and `ops forget-member` tells about them.
- **Database:** adds the tables `mentor_availability` and `mentor_availability_overrides`, and the columns `buffer_minutes`, `min_notice_hours` and `max_advance_days` in `mentor_profiles`. Nothing is removed.
- **For builders:** `freeSlots` in `server/slots.ts` works the times out from hours, a moment and what is booked, and reads no clock and no database. `mentorSlots` in `server/availability.ts` does it for a mentor. `momentOf` and `dateAt` in `time-zone.ts` go between the clocks of a zone and a moment.
