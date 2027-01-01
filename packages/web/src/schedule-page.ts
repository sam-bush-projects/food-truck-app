// The owner's schedule: the coming stops and the form for one.
import { html } from "hono/html";
import { form, page } from "./auth/pages.ts";
import { taps, type Action } from "./check-in.ts";
import { backSoon, clock, dated, times, toDenver, weekday } from "./denver-time.ts";
import { input, messages } from "./owner-page.ts";
import { MAP_ASSETS } from "./public-page.ts";
import type { Skipped } from "./repeat.ts";
import { canChange, type OwnStop, type TypedStop } from "./schedule.ts";
import { ANSWER_TIME } from "./stop-state.ts";

// The map's files are for choosing the point.
const HEAD = html`${MAP_ASSETS}
  <style>
    li {
      border: 1px solid #ddd;
    }
    #asked form {
      margin-bottom: 16px;
    }
    textarea {
      font: inherit;
      width: 100%;
      margin-top: 8px;
    }
    input[type="checkbox"] {
      width: 24px;
      min-height: 24px;
      vertical-align: middle;
    }
    summary {
      padding: 12px 0;
      cursor: pointer;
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
function stopForm(action: string, typed: TypedStop, wrong: string[], extra: unknown) {
  const fields = html`${messages(wrong)} ${input("place", "Place", "text", typed.place)}
    <p>Tap the map to set where your truck will stand.</p>
    <div id="map" hidden></div>
    <p id="map-note">The map is unavailable. Type the latitude and longitude.</p>
    <button type="button" id="type-point" hidden>Type the latitude and longitude</button>
    <div id="point">
      ${input("lat", "Latitude", "text", typed.lat, false)}
      ${input("lon", "Longitude", "text", typed.lon, false)}
    </div>
    <p>Times are Provo and Orem local time.</p>
    ${input("start", "Starts", "datetime-local", typed.start)}
    ${input("end", "Ends", "datetime-local", typed.end)} ${extra}
    <button>Save stop</button>`;
  return form(action, fields);
}

const EMPTY: TypedStop = { place: "", lat: "", lon: "", start: "", end: "" };

const repeatBox = (ticked = false) =>
  html`<p>
    <label>
      <input type="checkbox" name="repeat" value="weekly" ${ticked ? "checked" : ""} />
      Repeat every week
    </label>
  </p>`;

const LABELS: Record<Action, string> = {
  "still-here": "Yes, we're still here",
  here: "We're here",
  "more-time": "Add 30 minutes",
  "back-soon": "Back soon",
  back: "We're back",
  leave: "We've left",
  "put-back": "We're still here",
};

function stateText(stop: OwnStop) {
  if (stop.leftAt !== null) return "You've left";
  if (stop.state === "back-soon") return backSoon(stop.backSoonUntil!);
  if (stop.state === "unconfirmed") return "Not confirmed";
  return stop.state === "open" ? "Open" : "Planned";
}

// The end that is shown goes along, so that a double tap doesn't add the time twice.
const tapForm = (stop: OwnStop, action: Action) =>
  form(
    `/schedule/${stop.id}/${action}`,
    html`${action === "more-time" ? html`<input type="hidden" name="end" value="${stop.endsAt}" />` : ""}
      <button>${LABELS[action]}</button>`,
  );

// What "Not here" reports ask, above the list. `map.js` keeps it up to date.
function question(stop: OwnStop) {
  const seen =
    stop.state === "unconfirmed"
      ? 'Customers now see "Not confirmed".'
      : `From ${clock.format(stop.askedAt! + ANSWER_TIME)} customers will see "Not confirmed".`;
  return html`<p>
      <strong>Customers say you're not at ${stop.place}. Are you still there?</strong>
    </p>
    <p>${seen}</p>
    ${tapForm(stop, "still-here")}`;
}

// The button is shown by `map.js`, which makes it work.
function post({ id, place, endsAt }: OwnStop, now: number) {
  const end = weekday.format(endsAt) === weekday.format(now) ? "" : `${weekday.format(endsAt)} `;
  const text = `We're open at ${place} until ${end}${clock.format(endsAt)}.`;
  return html`<textarea id="post-${id}" aria-label="Post to copy" rows="3" readonly>
${text}</textarea>
    <button type="button" data-copy="post-${id}" hidden>Copy</button>`;
}

// Asks first: it can't be undone, and it takes an open pin down.
const cancel = (stop: OwnStop) =>
  html`<details>
    <summary>Cancel</summary>
    ${form(`/schedule/${stop.id}/cancel`, html`<button>Yes, cancel this stop</button>`)}
  </details>`;

const stopRepeating = (stop: OwnStop) =>
  html`<p>Repeats every week</p>
    <details>
      <summary>Stop repeating</summary>
      <p>This date stays. Every later date goes.</p>
      ${form(`/schedule/${stop.id}/stop-repeat`, html`<button>Yes, stop repeating</button>`)}
    </details>`;

const skippedText = ({ startsAt, place, other }: Skipped) =>
  `${dated.format(startsAt)}: your weekly stop at ${place} wasn't added, because it overlaps your stop at ${other}.`;

export function schedulePage(
  stops: OwnStop[],
  now: number,
  typed = EMPTY,
  wrong: string[] = [],
  refused: string[] = [],
  skipped: Skipped[] = [],
) {
  const items = stops.map(
    (stop) =>
      html`<li>
        <h3>${stop.place}</h3>
        <p>${stateText(stop)}</p>
        <p><strong>${times(stop, now)}</strong></p>
        ${canChange(stop) ? html`<p><a href="/schedule/${stop.id}">Change</a></p>` : ""}
        ${stop.state === "open" ? post(stop, now) : ""}
        ${taps(stop, now)
          .filter((action) => action !== "still-here")
          .map((action) => tapForm(stop, action))}
        ${stop.leftAt === null ? cancel(stop) : ""} ${stop.repeats ? stopRepeating(stop) : ""}
      </li>`,
  );
  const list = items.length
    ? html`<ul>
        ${items}
      </ul>`
    : html`<p>No stops are planned yet.</p>`;
  return page(
    html`${messages([...refused, ...skipped.map(skippedText)])}
      <p id="stale" hidden>This page may be out of date. Reload it to check.</p>
      <div id="asked">${stops.filter((stop) => stop.askedAt !== null).map(question)}</div>
      ${list}
      <h3>Add a stop</h3>
      ${stopForm("/schedule", typed, wrong, repeatBox(typed.repeat))}`,
    "My schedule",
    HEAD,
  );
}

export const changePage = (id: number, typed: TypedStop, repeated: boolean, wrong: string[] = []) =>
  page(
    html`${stopForm(`/schedule/${id}`, typed, wrong, repeated ? html`<p>This changes only this date.</p>` : "")}
      <p><a href="/schedule">Back to my schedule</a></p>`,
    "Change stop",
    HEAD,
  );
