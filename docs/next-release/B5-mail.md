# B5. Mail about sessions

- **New:** with a mail server in the settings, a mentor gets a mail when a student asks for a session, and each of the two when the other confirms, declines or cancels. It says who, when and where to look, and has the link to the call once the session is confirmed. What the two wrote isn't in it.
- **New settings:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM`. All may stay empty or be missing: the site then sends no mail, and works the same. [Going online](../going-online.md) has a step for them.
- **Rules:** a mail goes out after the session is stored, and one that fails changes nothing. The server then notes the kind of error, without an address or a name. A password goes only over an encrypted connection. A mentor gets a mail about at most five requests of one student in a day.
- **Changed:** when there is a mail server, `/privacy` tells about the mails and names it, and the words next to the sign-in button say what the address is for.
- **For builders:** `nodemailer` is new. Only `server/mail.ts` uses it.
