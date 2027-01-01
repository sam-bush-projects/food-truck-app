// The owner's schedule: the coming stops and the form for one.
import { html } from "hono/html";
import { form, page } from "./auth/pages.ts";
import { times } from "./denver-time.ts";
import { input, messages } from "./owner-page.ts";
import { MAP_ASSETS } from "./public-page.ts";
import type { OwnStop, TypedStop } from "./schedule.ts";

// The map's files are for choosing the point.
const HEAD = html`${MAP_ASSETS}
  <style>
    li {
      border: 1px solid #ddd;
    }
  </style>`;

// The point's inputs aren't `required`: hidden and empty, they would block the form silently.
function stopForm(typed: TypedStop, wrong: string[]) {
  const fields = html`${messages(wrong)} ${input("place", "Place", "text", typed.place)}
    <p>Tap the map to set where your truck will stand.</p>
    <div id="map" hidden></div>
    <p id="map-note">The map is unavailable. Type the latitude and longitude.</p>
    <div id="point">
      ${input("lat", "Latitude", "text", typed.lat, false)}
      ${input("lon", "Longitude", "text", typed.lon, false)}
    </div>
    <p>Times are Provo and Orem local time.</p>
    ${input("start", "Starts", "datetime-local", typed.start)}
    ${input("end", "Ends", "datetime-local", typed.end)}
    <button>Save stop</button>`;
  return form("/schedule", fields);
}

const EMPTY: TypedStop = { place: "", lat: "", lon: "", start: "", end: "" };

export function schedulePage(stops: OwnStop[], now: number, typed = EMPTY, wrong: string[] = []) {
  const items = stops.map(
    (stop) =>
      html`<li>
        <h3>${stop.place}</h3>
        <p>${stop.state === "open" ? "Open" : "Planned"}</p>
        <p><strong>${times(stop, now)}</strong></p>
      </li>`,
  );
  const list = items.length
    ? html`<ul>
        ${items}
      </ul>`
    : html`<p>No stops are planned yet.</p>`;
  return page(
    html`${list}
      <h3>Add a stop</h3>
      ${stopForm(typed, wrong)}`,
    "My schedule",
    HEAD,
  );
}
