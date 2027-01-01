// How mail leaves the site: by SMTP, or to the terminal while developing.
import { createTransport } from "nodemailer";

export type Mail = { to: string; subject: string; text: string };
export type SendMail = (mail: Mail) => Promise<void>;

const TIMEOUT_MS = 10_000;

export const printMail: SendMail = async ({ to, subject, text }) => {
  console.log(`\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`);
};

export function smtpMailer(url: string, from: string): SendMail {
  const transport = createTransport({
    url,
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
    dnsTimeout: TIMEOUT_MS,
  });
  return async ({ to, subject, text }) => {
    // An address object is used as it is. A string would be parsed, maybe into several.
    await transport.sendMail({ from, to: { name: "", address: to }, subject, text });
  };
}
