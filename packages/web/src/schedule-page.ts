// The owner's schedule: the coming stops and the form for one.
import { html } from "hono/html";
import { form, page } from "./auth/pages.ts";
import { times, toDenver } from "./denver-time.ts";
import { input, messages } from "./owner-page.ts";
import { MAP_ASSETS } from "./public-page.ts";
import { canChange, type OwnStop, type TypedStop } from "./schedule.ts";

// The map's files are for choosing the point.
const HEAD = html`${MAP_ASSETS}
  <style>
    li {
      border: 1px solid #ddd;
    }
  </style>`;

export const typedStop = (stop: OwnStop): TypedStop => ({
  place: stop.place,
  lat: String(stop.lat),
  lon: String(stop.lon),
  start: toDenver(stop.startsAt),
  end: toDenver(stop.endsAt),
});

// The point's inputs aren't `required`: hidden and empty, they would block the form silently.
function stopForm(action: string, typed: TypedStop, wrong: string[]) {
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
  return form(action, fields);
}

const EMPTY: TypedStop = { place: "", lat: "", lon: "", start: "", end: "" };

export function schedulePage(stops: OwnStop[], now: number, typed = EMPTY, wrong: string[] = []) {
  const items = stops.map(
    (stop) =>
      html`<li>
        <h3>${stop.place}</h3>
        <p>${stop.state === "open" ? "Open" : "Planned"}</p>
        <p><strong>${times(stop, now)}</strong></p>
        ${canChange(stop) ? html`<p><a href="/schedule/${stop.id}">Change</a></p>` : ""}
        ${form(`/schedule/${stop.id}/cancel`, html`<button>Cancel</button>`)}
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
      ${stopForm("/schedule", typed, wrong)}`,
    "My schedule",
    HEAD,
  );
}

export const changePage = (id: number, typed: TypedStop, wrong: string[] = []) =>
  page(
    html`${stopForm(`/schedule/${id}`, typed, wrong)}
      <p><a href="/schedule">Back to my schedule</a></p>`,
    "Change stop",
    HEAD,
  );
