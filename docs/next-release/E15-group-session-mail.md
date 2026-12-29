# E15. Mail about group sessions

- **New:** with a mail server in the settings, whoever takes a seat in a group session gets a mail with the time and the link to the call. They get another when its mentor changes the time or the link, or calls it off. Who turned mail off in `/settings` gets none.
- **What is in it:** the title, when it is on the reader's own clocks, the mentor's name and the link. Why it was called off stays on the site.
- **New limit:** once someone has a seat, a mentor can change the time or the link 5 times. After that they can call the session off and plan a new one.
- **Changed:** `/privacy` tells about these mails.
- **Database:** adds the column `moves` to `group_sessions`. Nothing is removed.
