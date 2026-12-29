/**
 * What the site keeps about people. Every sentence here is a promise about the code and the setup in deploy/: when one
 * of them changes what is kept, who sees it or for how long, this page changes in the same commit.
 */
import { BulletList } from "@patria/platform-kit/parts/lesson-body";
import { Page } from "@patria/platform-kit/parts/page";
import { PageHeader } from "@patria/platform-kit/parts/page-header";
import { Section } from "@patria/platform-kit/parts/section";
import { Text } from "@patria/platform-kit/parts/text";
import { TextLink } from "@patria/platform-kit/parts/text-link";
import type { Metadata } from "next";
import { connection } from "next/server";
import { pageTags } from "@/server/link-tags";
import { settings } from "@/server/settings";
import { siteName } from "@/site";

// The contact address is a setting, read on every visit.
export const dynamic = "force-dynamic";

export const generateMetadata = (): Promise<Metadata> =>
  pageTags({ path: "/privacy", title: "Privacy", description: `What ${siteName} keeps about you, why, and how to have it deleted.` });

export default async function PrivacyPage() {
  await connection();
  const { CONTACT_EMAIL: email, SMTP_HOST: mailServer } = settings();
  return (
    <Page name="privacy" width="narrow">
      <PageHeader title="Privacy" description={`What ${siteName} keeps about you, why, and how to have it deleted.`} />

      <Section title="If you only read">
        <Text>You need no account. The site sets no cookie while you read. We add no ads, and no tools that count visitors or follow what you read.</Text>
        <Text>Your visit still passes through the companies below, and a lesson with a video brings in YouTube.</Text>
      </Section>

      <Section title="If you sign in">
        <Text>You need an account to write, to book a session with a mentor, and to save a course for later, mark a lesson as finished, bookmark it or keep a note. You sign in with Google, so we never see or keep a password. From Google we keep:</Text>
        <BulletList
          items={[
            "your name, which readers see on your courses, on what you ask under a lesson, and on what you say about a session with a mentor",
            `your email address, so we know which account is yours${mailServer ? ", and to write to you about your sessions" : ""}. Other members and readers are never shown it`,
            "the address of your Google picture, which only you see, next to the menu. Your browser gets the picture from Google",
            "the number Google uses for your account, so you get the same account next time",
          ]}
        />
        <Text>
          We also keep whether you are a student or a mentor, because only a mentor can write. Admins can look you up by name. They see which of the two you are,
          when you first signed in and how many of your courses are published, but not your email address.
        </Text>
        <Text>
          The first time, we ask for your time zone and for topics you would like to learn about. You can skip both. We keep what you answer, for the times of your
          sessions and to show you what fits you. Only you see it. You can change both in your <TextLink href="/settings">settings</TextLink>.
        </Text>
        <Text>
          There you can also say what you do now, what you want to reach, and where your pages on GitHub, LinkedIn or elsewhere are. You can leave it all empty. Only you see it, and a
          mentor you asked for a session, next to that session, until one of you calls it off. Other members and the admins never do.
        </Text>
        <Text>
          If you ask to become a mentor, we keep what you write there: who you are, what you can teach and a link to your work. Only you and the admins can read
          it. With it we keep the answer, the note an admin may write to you, and which admin answered. You see the note, but not who wrote it.
        </Text>
        <Text>
          If you are a mentor and save a page about yourself, everyone can read it, also without an account: your name, what you write about yourself, your
          topics, languages and time zone, what you offer, how long your sessions are and whether you take new ones. Every member can read what a student should
          know before they ask. We also keep your usual link to the call, which only you see. If you say when you have time, everyone can see the free times that come out of it, but only you see the hours you gave. An admin can suspend
          the page, and then only you see any of this.
        </Text>
        <Text>
          If you ask a mentor for a session, we keep with whom and when it is, what you want to talk about, the course or lesson if you named one, and what became of it: whether it was confirmed, whether one of
          you moved it and from when, whether you missed it, the link to the call, what either of you wrote when you answered or cancelled, and what the mentor wrote down after the call.
          Only the two of you can read that, not other members or the admins. Neither of you sees the other's email address. Everyone can see that the mentor
          isn't free at that time any more, but not why. Who misses sessions again and again can't ask for new ones for a few days. Admins see who that is and
          how many it were, not with whom.
        </Text>
        <Text>
          After a session you can write a review of it. Everyone can read it on the page of the mentor, also without an account: your name, what you wrote and when, but not
          when the session was or what it was about. An admin can hide it, and then only the two of you and the admins see it. Everyone also sees how many sessions a mentor completed.
        </Text>
        <Text>
          You can ask the author about a lesson. Until they answer, only you, they and the admins see your question, and you can take it back. From then on everyone can read
          both under the lesson, also without an account, with your name. The author or an admin can hide it.
        </Text>
        <Text>
          If you hand in work for an assignment, we keep the link, what you say about it, when you sent it, and what the author of the course says back. Only the two of you can
          read that, not other members or the admins. You can take it back, and then all of it is deleted.
        </Text>
        <Text>
          If you take a seat in a group session, we keep that, and when you took it. Its mentor sees your name, nobody else does, and other people only see how many seats
          are left. If you give it up, the mentor doesn't see your name any more. A group session that you plan can be read by everyone, but its link only by who has a seat.
        </Text>
        {mailServer && (
          <Text>
            We send you a mail when someone asks you for a session, or when the other person confirms, declines, moves or cancels one, and we remind you a day and an hour before one starts. You also get one when you take a seat in a group session, and when its mentor changes the time or the link, or calls it off. If you ask for it on the page of a mentor, you get one when they have free times. A mail says who, when, and the link to the
            call once it is confirmed, and the title of a group session, but nothing else that anyone wrote. We send no other mail, and in your settings you can say that you want none of it.
          </Text>
        )}
        <Text>
          If you save a course, or mark a lesson as finished or bookmark it, we keep which one and when, so you find it on each of your devices. The same goes for a note you write
          under a lesson, and for a mentor you save. If you want to hear once they have free times, we keep that too, and when we last told you. Only you see these, not the course's author, the mentor or an admin. Your account doesn't say which lessons you opened.
        </Text>
        <Text>We don't keep your IP address (your internet connection's number) or which browser you use with your account.</Text>
        <Text>Google knows that you signed in here.</Text>
      </Section>

      <Section title="What you write">
        <BulletList
          items={[
            "Anyone can read a published course, with your name on it.",
            "Your name on a published course leads to your page as a mentor, or to a list of your published courses. The address of both holds the number the site gave your account, made of random letters, not your email address.",
            "A draft or an unpublished course can be read only by you, not by other members or by admins.",
            "An admin can take a published course off the catalog, and later allow you to publish it again. Admins see its title and your name in a list.",
            "We store a new copy of each picture you add, without the place or the camera a photo remembers. Readers can see it while a published course of yours shows it. Otherwise only you can.",
            "A file you add for readers to download is stored as you sent it, with whatever it says about itself, such as an author's name inside a document. Its card starts with the name it had on your device, without the ending. Readers see what the card says, so change it there if it tells more than you mean to. Readers can download it while a published course of yours shows it. Otherwise only you can.",
          ]}
        />
        <Text>The people who run the server can technically see everything that is stored on it.</Text>
      </Section>

      <Section title="What stays in your browser">
        <BulletList
          items={[
            "While you sign in, a cookie lives for a few minutes. After that, one keeps you signed in for 30 days, or until you sign out.",
            "While you write a course or an assignment, a note, your page as a mentor, a request for a session, what you talked about in one, a group session you plan, a question or an answer under a lesson, or work you hand in or give feedback on, text that isn't saved yet is also kept in that browser tab. Signing out or closing the tab clears it.",
            "When you switch between light and dark, your browser remembers which one you chose. It isn't sent to us.",
            "The catalog remembers whether you chose covers or a list. Your browser also remembers the last lesson you opened, so the catalog can offer to go on there. Neither is sent to us.",
          ]}
        />
      </Section>

      <Section title="Videos from YouTube">
        <Text>
          A lesson with a video loads YouTube's player when you open it or scroll near the video, before you press play. YouTube, which belongs to Google, then gets
          your IP address, details about your browser, and the address of this site, but not which lesson you're reading.
        </Text>
        <Text>
          We use the player that YouTube calls privacy-enhanced: YouTube says that what you watch there isn't used to personalise what it shows you. We
          can't promise what YouTube stores in your browser, and YouTube's own privacy rules apply.
        </Text>
      </Section>

      <Section title="Who else handles it">
        <BulletList
          items={[
            "Cloudflare: every visit passes through it, so it sees your IP address and what you send and get.",
            "The company that rents us the server: everything the site stores is on that server.",
            "A storage service away from the server, where the backups are.",
            "Google: for signing in, your picture and YouTube videos.",
            ...(mailServer ? [`The mail server ${mailServer}: it sends our mails about sessions, so it sees your email address and what they say. So does whoever keeps your mail.`] : []),
          ]}
        />
        <Text>We don't sell what we keep, or give it to anyone for ads.</Text>
      </Section>

      <Section title="Notes the server keeps">
        <Text>
          For each visit the server notes the time, the page's address without anything after a question mark (so not what you searched for), whether
          it worked, how big the answer was and how long it took. Your IP address isn't in it.
        </Text>
        <Text>
          When something goes wrong, the note about it can hold more, such as what you searched for, your email address or a bit of what was being saved. Old notes are
          deleted as new ones need the room.
        </Text>
      </Section>

      <Section title="How long we keep it">
        <BulletList
          items={[
            "Your account and your courses: until you delete a course, or your account.",
            "What you answered when you first signed in: as long as your account.",
            "What you sent to become a mentor, with its answer: as long as your account.",
            "Your page and your hours as a mentor: as long as your account. While you aren't a mentor, nobody sees them.",
            "A session you asked for, or that someone asked you for: until one of the two accounts is deleted. Then it is gone for the other person too, and so is what was said about it.",
            "Which courses and mentors you saved, and which lessons you finished or bookmarked: until you take that back, or as long as your account.",
            "What you asked under a lesson, with its answer: until you take it back, which you can before it is answered, or as long as your account. When the lesson is deleted, it is deleted too.",
            "Your notes: until you clear them, or as long as your account. When a lesson is deleted, the notes under it are deleted too.",
            "A picture or a file that none of your lessons uses: at least a week, then a nightly clean-up removes it. When your space for pictures and files is full, it can go after a day.",
            "Backups: every night we copy what is stored to a place away from the server. The copy is private, but not locked with a key of our own. It is deleted after about 30 days.",
            "Each update of the site also leaves a copy of the database on the server, deleted after about 30 days.",
          ]}
        />
      </Section>

      <Section title="Having everything deleted">
        <Text>
          You can delete a course yourself, in My courses, and your whole account in your <TextLink href="/settings">settings</TextLink>. That takes away at once, and for good: your account, your sign-ins on every
          device, your courses, your pictures and files, what you sent to become a mentor, your page and your hours as a mentor, your sessions and what was said about them, your group sessions and seats, what you
          asked under lessons, the work you handed in, what you wrote about yourself, which courses and mentors you saved, which lessons you finished or bookmarked, and your notes. You can also ask us to do it.
        </Text>
        <Text>
          Copies stay in the backups for about 30 days. If we have to bring back a backup from before you asked us, we delete your things again. When you deleted your account yourself, we can&rsquo;t know that any more: sign
          in and delete it again, or tell us.
        </Text>
      </Section>

      <Section title="Who to ask">
        {email ? (
          <Text>
            Write to <TextLink href={`mailto:${email}`}>{email}</TextLink>. To have something deleted, write from the email address you sign in with,
            so we know it's you.
          </Text>
        ) : (
          <Text>
            No email address for this is set up yet. {siteName} belongs to the Patria Developer community: ask a member of it, the way you usually
            reach them, to pass your question to an admin.
          </Text>
        )}
      </Section>
    </Page>
  );
}
