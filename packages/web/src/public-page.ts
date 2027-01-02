import { html } from "hono/html";
import { backSoon, times } from "./denver-time.ts";
import type { PublicStop } from "./public-stops.ts";
import { isLate, isReportable } from "./stop-state.ts";

export const SITE_NAME = "Food Truck Map";

function tag(stop: PublicStop, now: number) {
  if (stop.state === "open") return html`<p class="tag open">Open</p>`;
  if (stop.state === "unconfirmed") return html`<p class="tag">Not confirmed</p>`;
  if (stop.backSoonUntil) return html`<p class="tag">${backSoon(stop.backSoonUntil)}</p>`;
  return isLate(stop, now) ? html`<p class="tag">Not here yet</p>` : "";
}

function section(id: string, title: string, empty: string, stops: PublicStop[], now: number) {
  const cards = stops.map(
    (stop) =>
      html`<li id="stop-${stop.id}">
        <h3>${stop.truck}</h3>
        ${tag(stop, now)}
        <p class="soft">${stop.food}</p>
        <p>${stop.place}</p>
        <p><strong>${times(stop, now)}</strong></p>
        <p>
          <a href="https://www.google.com/maps/dir/?api=1&amp;destination=${stop.lat},${stop.lon}"
            >Directions</a
          >
        </p>
        ${isReportable(stop.state) ? html`<p><a href="/stops/${stop.id}/not-here">Truck not here?</a></p>` : ""}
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

export const STYLE = html`<style>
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
  #map {
    height: 60vh;
    min-height: 280px;
    border-radius: 16px;
    margin-top: 16px;
  }
  #map-note {
    margin-top: 16px;
  }
  .pin {
    background: #ffd34d;
    color: var(--ink);
    border: 2px solid #fff;
    border-radius: 8px;
    padding: 3px 8px;
    font-size: 13px;
    line-height: 1.2;
    text-align: center;
    text-decoration: none;
  }
  .pin.open,
  .pin.back-soon,
  .pin.unconfirmed {
    z-index: 1; /* never under a planned stop at the same place */
  }
  .pin.open {
    background: #00705f;
    color: #fff;
  }
  .pin span {
    display: block;
  }
</style>`;

// On the red background, so white.
export const FOOTER = html`<p style="text-align:center;padding:16px">
  <a href="/privacy" style="color:#fff">Privacy</a>
</p>`;

/** What a page with a map loads. */
export const MAP_ASSETS = html`<link rel="stylesheet" href="/vendor/maplibre-gl.css" />
  <script src="/vendor/pmtiles.js" defer></script>
  <script type="module" src="/map.js"></script>`;

export function publicPage(stops: PublicStop[], now: number) {
  const open = stops.filter((stop) => stop.state !== "planned");
  const later = stops.filter((stop) => stop.state === "planned");
  return html`<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${SITE_NAME}</title>
        ${MAP_ASSETS} ${STYLE}
      </head>
      <body>
        <header>
          <h1>${SITE_NAME}</h1>
          <p>A truck shows as open once it checks in.</p>
        </header>
        <main>
          <div id="map" hidden></div>
          <p id="map-note" class="card">The map is unavailable. The list shows every stop.</p>
          <p id="stale" class="card" hidden>
            This page may be out of date: we can't reach the site.
          </p>
          <div id="stops">
            ${section("open", "Open now", "No trucks are open right now.", open, now)}
            ${section("later", "Coming later", "No stops are planned yet.", later, now)}
          </div>
          <p class="card">Own a truck? <a href="/sign-in">Sign in</a></p>
        </main>
        ${FOOTER}
      </body>
    </html>`;
}
