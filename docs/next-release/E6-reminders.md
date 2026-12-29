# E6. Reminders of a session

- **New:** with a mail server in the settings, both people get a mail a day before a confirmed session and another one an hour before. It says when and with whom, and has the link to the call, and the address to move or cancel it.
- **Rules:** nobody is reminded twice of the same session, unless it moves. Who agreed on it less than a day before gets only the last one. Nothing that the two wrote is in it.
- **New:** the command `ops send-reminders`, and the timer `patria-reminders.timer`, which runs it every 10 minutes. Without a mail server it does nothing.
- **For a server that is there already:** run `bun run server setup` once more after this version is online. It adds the timer. `bun run server status` lists it, and `bun run server logs reminders` says what it sent.
- **Changed:** `/privacy` tells about the reminders.
- **Database:** adds the columns `reminder_24h_sent_at` and `reminder_1h_sent_at` to `mentorship_bookings`. Nothing is removed.
- **For builders:** `openMail` in `server/mail.ts` sends many mails over one connection. The words of all mails are in `server/booking-words.ts`, which loads nothing of Next, so a command can use it.
