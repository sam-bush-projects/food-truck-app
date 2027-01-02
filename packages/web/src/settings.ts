// The server's settings from the environment. An empty one counts as unset.
// The messages name a setting and never show its value.
import { normalEmail } from "./auth/sign-in.ts";

const scheme = (url: string) => (URL.canParse(url) ? new URL(url).protocol : "");
/** The characters an HTTP header name may have. */
const HEADER_NAME = /^[\w!#$%&'*+.^`|~-]+$/;

export function readSettings(env: NodeJS.ProcessEnv) {
  const hostname = env["HOST"] || "127.0.0.1";
  const port = Number(env["PORT"] || 3000);
  const publicUrl = env["PUBLIC_URL"] || `http://localhost:${port}`;
  const smtpUrl = env["SMTP_URL"];
  const from = env["MAIL_FROM"];
  const adminEmail = env["ADMIN_EMAIL"];
  const contactEmail = env["CONTACT_EMAIL"];
  const hashKey = env["HASH_KEY"];
  const clientIpHeader = env["CLIENT_IP_HEADER"];
  const https = scheme(publicUrl) === "https:";

  if (adminEmail && !normalEmail(adminEmail)) throw new Error("ADMIN_EMAIL must be one address");
  if (contactEmail && !normalEmail(contactEmail)) {
    throw new Error("CONTACT_EMAIL must be one address");
  }
  if (!/^https?:$/.test(scheme(publicUrl))) throw new Error("PUBLIC_URL must be http or https");
  if (smtpUrl && !/^smtps?:$/.test(scheme(smtpUrl))) throw new Error("SMTP_URL must be smtp(s)");
  if (smtpUrl && !from) throw new Error("SMTP_URL is set, so MAIL_FROM is needed too");
  if (!smtpUrl && https) {
    throw new Error("An https PUBLIC_URL needs SMTP_URL, or sign-in links only reach the terminal");
  }
  if (https && smtpUrl && scheme(smtpUrl) !== "smtps:") {
    throw new Error("An https PUBLIC_URL needs an smtps: SMTP_URL");
  }
  if (https && !hashKey) throw new Error("An https PUBLIC_URL needs HASH_KEY");
  if (clientIpHeader && !HEADER_NAME.test(clientIpHeader)) {
    throw new Error("CLIENT_IP_HEADER must be a header name");
  }

  return {
    hostname,
    port,
    publicUrl,
    clientIpHeader,
    smtp: smtpUrl && from ? { url: smtpUrl, from } : undefined,
    adminEmail,
    contactEmail,
    hashKey,
  };
}
