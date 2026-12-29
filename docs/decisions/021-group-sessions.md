# 21. Group sessions

**Decision.** A mentor plans a session for many at a set time, with a number of seats. Everyone can read about it, and a member takes a seat at once, without asking. The link to the call is only for the mentor and for who has a seat.

**Why.** Many students have the same question, and a mentor has a few hours a week. One call with twenty of them helps more than one of them twenty times. A booking has two people and an answer. This has many and none, so it has tables of its own, and the rules of [decision 19](019-mentorship-booking.md) stay as they are.

## Seats

- **There are never more people than seats.** Taking a seat locks the row of the session, counts, and only then writes. So of many who want the last seat at the same moment, exactly one gets it, and the others read that all are taken.
- Taking a seat again, and giving up one that isn't there, change nothing. So an answer that got lost does no harm.
- Whoever gives a seat up makes room at once, and can take one again while there is any. There is no waiting list: we add one when two people ask for it.
- A seat can be taken until the session ends, also while it is running.
- The number of seats can't become smaller than the number that is taken.
- A mentor needs no seat in their own session.

## Who reads what

| | Everyone | Who has a seat | Its mentor |
| --- | --- | --- | --- |
| What it is about, when, with whom, how many seats are left | Yes | Yes | Yes |
| The link to the call and the file for a calendar, until it ends | No | Yes | Yes |
| Why it was called off | No | Yes | Yes |
| The names of who has a seat | No | No | Yes |

Nobody sees an email address. When an admin suspends the mentor's page, or the mentor loses the role, nobody finds the session any more or takes a seat. Who has one still sees it, and its mentor can still call it off.

## Mail

- With a mail server in the settings, whoever takes a seat gets a mail with the time and the link. Taking one again after giving it up sends nothing: pressing on and on would send as many mails.
- Everyone with a seat gets one when the time or the link changes, and when the session is called off. The mentor sees only names, so they couldn't tell them.
- The time and the link can change 5 times once someone has a seat, so nobody's inbox is filled. The site counts it in `moves`.
- A mail holds the title, the mentor's name, the time and the link. The reader chose this session, so its title may be in it. What else the mentor wrote stays on the site.
- They go out one after the other, once the page has its answer. The ones that are left when the app stops at that moment aren't sent. "My sessions" always has the truth.

## The mentor's time

- A group session and a booking of the same mentor can't overlap. Planning one is refused while another session holds that time, and its time isn't offered for booking. Both lock the mentor's page first, so neither slips past the other.
- It doesn't count for the most sessions a mentor takes in a day or a week: they plan it themselves.
- It doesn't have to be in the hours they give for bookings.

## The states

| State | Means | Who can bring it there |
| --- | --- | --- |
| `scheduled` | It will take place, or it is over and the mentor hasn't said more | The mentor, by planning it |
| `cancelled` | Called off, with a reason | The mentor, before it ends |
| `completed` | It took place | The mentor, after it started |

Nothing leads out of the last two. A mentor changes what it is about, when it is and how many seats it has until it starts.

| What | Limit |
| --- | --- |
| Title | 100 letters |
| What it is about | 2,000 letters |
| Seats | 1 to 500 |
| Length | 30, 45, 60, 90, 120 or 180 minutes |
| How far ahead | 180 days |
| Group sessions of one mentor that are ahead | 20 |
| Changes of the time or the link once someone has a seat | 5 |
