import { html } from "hono/html";
import type { PublicStop } from "./public-stops.ts";

const SITE_NAME = "Food Truck Map";

const inDenver = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", ...options });
const weekday = inDenver({ weekday: "short" });
const clock = inDenver({ hour: "numeric", minute: "2-digit" });

/** For example "Wed 11:30 AM to 2:00 PM". The end has its own weekday if it is another day. */
function times({ startsAt, endsAt }: PublicStop): string {
  const [first, last] = [weekday.format(startsAt), weekday.format(endsAt)];
  const end = first === last ? "" : `${last} `;
  return `${first} ${clock.format(startsAt)} to ${end}${clock.format(endsAt)}`;
}

function tag(stop: PublicStop, now: number) {
  if (stop.state === "open") return html`<p class="tag open">Open</p>`;
  return stop.startsAt <= now ? html`<p class="tag">Not here yet</p>` : "";
}

function section(id: string, title: string, empty: string, stops: PublicStop[], now: number) {
  const cards = stops.map(
    (stop) =>
      html`<li id="stop-${stop.id}">
        <h3>${stop.truck}</h3>
        ${tag(stop, now)}
        <p class="soft">${stop.food}</p>
        <p>${stop.place}</p>
        <p><strong>${times(stop)}</strong></p>
        <p>
          <a href="https://www.google.com/maps/dir/?api=1&amp;destination=${stop.lat},${stop.lon}"
            >Directions</a
          >
        </p>
      </li>`,
  );
  return html`<section aria-labelledby="${id}">
    <h2 id="${id}">${title}</h2>
    ${
      cards.length
        ? html`<ul>
            ${cards}
          </ul>`
        : html`<p class="card">${empty}</p>`
    }
  </section>`;
}

const STYLE = html`<style>
  :root {
    color-scheme: light;
    --red: #d9361f;
    --ink: #241a17;
    --soft: #6b5a54;
  }
  * {
    box-sizing: border-box;
  }
  body {
    margin: 0;
    background: var(--red);
    color: var(--ink);
    font:
      16px/1.45 system-ui,
      sans-serif;
    overflow-wrap: anywhere;
  }
  header,
  main {
    max-width: 36rem;
    margin: auto;
    padding: 0 16px;
  }
  header {
    color: #fff;
    text-align: center;
    padding-top: 22px;
  }
  h1,
  h2,
  h3,
  p {
    margin: 0;
  }
  h1,
  h2 {
    line-height: 1.1;
  }
  h2 {
    color: #fff;
    font-size: 24px;
    margin: 24px 0 8px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li,
  .card {
    background: #fff;
    border-radius: 16px;
    padding: 14px 16px;
    margin-bottom: 10px;
  }
  .soft {
    color: var(--soft);
  }
  .tag {
    display: inline-block;
    background: #ffd34d;
    border-radius: 8px;
    padding: 2px 8px;
    font-size: 14px;
    font-weight: 700;
  }
  .tag.open {
    background: #d9f3ec;
    color: #00705f;
  }
</style>`;

export function publicPage(stops: PublicStop[], now: number) {
  const open = stops.filter((stop) => stop.state === "open");
  const later = stops.filter((stop) => stop.state === "planned");
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${SITE_NAME}</title>
        ${STYLE}
      </head>
      <body>
        <header>
          <h1>${SITE_NAME}</h1>
          <p>A truck shows as open once it checks in.</p>
        </header>
        <main>
          ${section("open", "Open now", "No trucks are open right now.", open, now)}
          ${section("later", "Coming later", "No stops are planned yet.", later, now)}
        </main>
      </body>
    </html>`;
}
