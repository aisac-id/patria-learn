# E3. The most sessions a mentor takes

- **New:** on "My hours" a mentor sets the most sessions they take in a day and in a week. Once a day or a week has that many, students see no free times in it, and the server refuses a request for one. To start with, as many as fit.
- **New:** declining or cancelling a session gives its place back at once. One that took place still counts, until Monday.
- **Database:** adds the columns `max_sessions_per_day` and `max_sessions_per_week` in `mentor_profiles`. Nothing is removed.
- **For builders:** `freeSlots` in `server/slots.ts` takes `perDay`, `perWeek` and the sessions that count. Days and weeks are those of the mentor's time zone.
