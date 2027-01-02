// The sign-in pages, and the frame the other private pages share: plain forms. Only the schedule has a script.
import { html } from "hono/html";
import { FOOTER, SITE_NAME, STYLE } from "../public-page.ts";

// Big enough to tap, and 16px so that phones don't zoom in on the field.
const FORM_STYLE = html`<style>
  input,
  button {
    font: inherit;
    width: 100%;
    min-height: 48px;
    margin-top: 8px;
    padding: 8px 12px;
  }
</style>`;

// HTML lets `head` and `body` be left out.
export const page = (content: unknown, title = "Sign in", head: unknown = "") =>
  html`<!doctype html>
    <html lang="en">
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${title} · ${SITE_NAME}</title>
      ${STYLE} ${FORM_STYLE} ${head}
      <header><h1>${SITE_NAME}</h1></header>
      <main>
        <h2>${title}</h2>
        <div class="card">${content}</div>
      </main>
      ${FOOTER}
    </html>`;

export const form = (action: string, content: unknown) =>
  html`<form method="post" action="${action}">${content}</form>`;

export const messagePage = (message: string) =>
  page(
    html`<p>${message}</p>
      <p><a href="/sign-in">Go to sign-in</a></p>`,
  );

export function signInPage(signedInAs?: string, approver = false) {
  if (signedInAs) {
    const out = form("/sign-out", html`<button>Sign out</button>`);
    return page(
      html`<p>Signed in as ${signedInAs}</p>
        <p><a href="/my-truck">My truck</a></p>
        ${approver ? html`<p><a href="/approvals">Trucks waiting for approval</a></p>` : ""} ${out}
        <p>
          <small><a href="/account/delete">Delete my account</a></small>
        </p>`,
    );
  }
  const fields = html`<p><label for="email">Email</label></p>
    <p><input id="email" name="email" type="email" autocomplete="email" required /></p>
    <button>Email me a sign-in link</button>`;
  return page(form("/sign-in", fields));
}

export function confirmPage(email: string, token: string) {
  const fields = html`<input type="hidden" name="token" value="${token}" />
    <button>Sign in</button>`;
  return page(
    html`<p>Sign in as <strong>${email}</strong>?</p>
      ${form("/sign-in/confirm", fields)}`,
  );
}

export function deletePage() {
  return page(
    html`<p>
        This deletes your account, your truck, its stops and weekly repeats, and the reports on
        them, and signs you out everywhere.
      </p>
      <p>It happens at once and can't be undone.</p>
      <p>
        A record of a sign-in link, with your email, goes within 2 hours. Backups hold the rest for
        up to 29 days more.
      </p>
      ${form("/account/delete", html`<button>Delete my account</button>`)}
      <p><a href="/sign-in">Keep my account and go back</a></p>`,
    "Delete my account",
  );
}

export const deletedPage = () =>
  page(
    html`<p>Your account is deleted.</p>
      <p><a href="/">Back to the map</a></p>`,
    "Account deleted",
  );
