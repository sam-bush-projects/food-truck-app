// `/privacy`: what is kept, for how long and where. It must stay true to the code.
import { html } from "hono/html";
import { page } from "./auth/pages.ts";

export function privacyPage(contactEmail?: string) {
  const questions = contactEmail
    ? html`<p>Questions? Write to <a href="mailto:${contactEmail}">${contactEmail}</a>.</p>`
    : "";
  return page(
    html`<h3>Visitors</h3>
      <p>
        No account, advertising or tracking. Your network address is held in memory to limit
        requests. "Truck not here?" stores a hashed cookie value and a hashed network address,
        deleted within a day, and sets a cookie that lasts a day.
      </p>
      <h3>Truck owners</h3>
      <p>
        We keep your email and your truck's details, stops and weekly repeats until you delete your
        account. A sign-in link record (the email typed and a hashed network address) is deleted
        within 2 hours. The sign-in cookie lasts 30 days.
      </p>
      <p>Everyone can see an approved truck's name, food and stops.</p>
      <h3>Deleting your account</h3>
      <p>
        Sign in and choose "Delete my account". It is deleted at once, except sign-in link records,
        which go within 2 hours. Backups hold the rest for up to 29 days more.
      </p>
      <h3>Where it is kept</h3>
      <p>
        The database is on the site owner's own server. Hourly backups of accounts, trucks and stops
        are in private storage at Cloudflare. Each is deleted 28 days later, or up to a day after
        that.
      </p>
      <p>
        Cloudflare carries all traffic and sees visitors' network addresses. Resend sends the
        sign-in emails and keeps them for 30 days. The street map comes from this site. The
        Directions link opens Google Maps.
      </p>
      ${questions}
      <p><a href="/">Back to the map</a></p>`,
    "Privacy",
  );
}
