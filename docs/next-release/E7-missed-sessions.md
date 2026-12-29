# E7. Sessions that a student missed

- **New:** once a confirmed session is over, its mentor can mark it as missed on `/my-mentorship`. Both then read "Missed". When it was a mistake, the mentor marks it as completed.
- **New:** who missed 2 sessions of the last 30 days can't ask for new ones for 7 days. The mentor's page says until when. The sessions they have stay as they are.
- **New for admins:** `/admin/mentors` lists who can't ask now, with how many sessions they missed, and a button that lets them ask again at once. It never says which sessions, or with whom.
- **Changed:** `/privacy` says who sees that.
- **Limits:** the 2, the 30 and the 7 are in `limits.ts`. [Decision 19](../decisions/019-mentorship-booking.md) says why.
- **Database:** adds `no_show_at` to `mentorship_bookings` and `no_shows_forgiven_at` to `members`. Nothing is removed, and no state is added: for an older version a missed session is a confirmed one that is over.
