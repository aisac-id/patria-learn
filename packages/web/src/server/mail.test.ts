import { createServer, type AddressInfo, type Server } from "node:net";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { openMail, sendMail, sendsMail, whyNot } from "./mail";
import { settings } from "./settings";

vi.mock("./settings", () => ({ settings: vi.fn() }));

/** A mail server that takes one mail, or says what `answers` has for a command. It keeps every line it gets. */
let server: Server;
let got: string[] = [];
let answers: Record<string, string> = {};
beforeEach(async () => {
  [got, answers] = [[], {}];
  server = createServer((socket) => {
    let reading = false;
    socket.on("error", () => {});
    socket.write("220 mail.test\r\n");
    socket.on("data", (data) => {
      for (const line of data.toString().split("\r\n").slice(0, -1)) {
        got.push(line);
        if (reading) {
          if (line === ".") socket.write("250 kept\r\n");
          reading &&= line !== ".";
          continue;
        }
        const command = line.split(/[ :]/)[0]!.toUpperCase();
        socket.write(`${answers[command] ?? { DATA: "354 go on", QUIT: "221 bye", EHLO: "250-mail.test\r\n250 AUTH PLAIN LOGIN" }[command] ?? "250 fine"}\r\n`);
        reading = command === "DATA";
      }
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  mail({});
});
afterEach(() => void server.close());
const mail = (more: object) =>
  vi.mocked(settings).mockReturnValue({ SMTP_HOST: "127.0.0.1", SMTP_PORT: (server.address() as AddressInfo).port, SMTP_USER: "", SMTP_PASS: "", SMTP_FROM: "site@example.org", ...more } as ReturnType<typeof settings>);
const letter = { to: "rina@example.com", subject: "Wulan asks you for a session", text: "Hello Rina,\n\n.\nBye\n" };

test("it reaches the mail server as one mail to one person", async () => {
  await sendMail(letter);
  expect(got).toContain("MAIL FROM:<site@example.org>");
  expect(got.filter((line) => line.startsWith("RCPT"))).toEqual(["RCPT TO:<rina@example.com>"]);
  for (const line of ["From: Patria Learn <site@example.org>", "To: rina@example.com", "Subject: Wulan asks you for a session", "Auto-Submitted: auto-generated", "Hello Rina,"]) expect(got).toContain(line);
  // A dot by itself would end the mail, so it is sent as two.
  expect(got).toContain("..");
});

test("a name or an address can't add a line, or someone else to write to", async () => {
  await sendMail({ ...letter, subject: "Eve\r\nBcc: other@example.com" });
  await sendMail({ ...letter, to: "rina@example.com, other@example.com" }).catch(() => {});
  expect(got.filter((line) => /^(bcc|cc):/i.test(line))).toEqual([]);
  expect(got.filter((line) => line.startsWith("RCPT") && line.includes("<other@example.com>"))).toEqual([]);
});

test("a password isn't sent to a server that doesn't encrypt", async () => {
  mail({ SMTP_USER: "me", SMTP_PASS: "very-secret" });
  answers.STARTTLS = "454 not now";
  await expect(sendMail(letter)).rejects.toThrow();
  expect(got.filter((line) => /auth/i.test(line))).toEqual([]);
  expect(got.join()).not.toContain(Buffer.from("\0me\0very-secret").toString("base64"));
});

test("it says so when the mail server refuses, or isn't there", async () => {
  answers.RCPT = "550 no such person: rina@example.com";
  await expect(sendMail(letter)).rejects.toMatchObject({ responseCode: 550 });
  await new Promise((done) => server.close(done));
  await expect(sendMail(letter)).rejects.toMatchObject({ code: expect.stringMatching(/^E/) });
});

test("many mails go over one connection, once the mail server let the site in", async () => {
  const post = await openMail();
  expect(got.filter((line) => line.startsWith("MAIL"))).toEqual([]);
  await post.send(letter);
  await post.send({ ...letter, to: "wulan@example.com" });
  post.close();
  expect(got.filter((line) => line.startsWith("EHLO"))).toHaveLength(2);
  expect(got.filter((line) => line.startsWith("RCPT"))).toEqual(["RCPT TO:<rina@example.com>", "RCPT TO:<wulan@example.com>"]);
});

test("it says before the first mail that the mail server is away, or doesn't let the site in", async () => {
  mail({ SMTP_USER: "me", SMTP_PASS: "very-secret" });
  answers.STARTTLS = "454 not now";
  await expect(openMail()).rejects.toThrow();
  mail({});
  await new Promise((done) => server.close(done));
  await expect(openMail()).rejects.toMatchObject({ code: expect.stringMatching(/^E/) });
});

test("only the kind of error is said, never its words", () => {
  expect(whyNot(Object.assign(new Error("550 no such person: rina@example.com"), { code: "EENVELOPE", responseCode: 550 }))).toBe("EENVELOPE 550");
  for (const error of [new Error("rina@example.com"), undefined, null, "rina@example.com"]) expect(whyNot(error)).toBe("no reason given");
});

test("without a mail server there is no mail", () => {
  expect(sendsMail()).toBe(true);
  mail({ SMTP_HOST: "" });
  expect(sendsMail()).toBe(false);
});
