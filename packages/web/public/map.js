// Draws the public map, or the owner's map for choosing a point. If anything fails before it
// loads, the page works without it.
/* global document, pmtiles */

const UNAVAILABLE = "The map is unavailable. The list shows every stop.";

/** A link to the stop's card. Text only: a truck's name is never read as HTML. */
export function createPin(/** @type {any} */ document, /** @type {any} */ properties) {
  const { id, truck, state, label } = properties;
  const pin = document.createElement("a");
  pin.href = `#stop-${id}`;
  pin.className = `pin ${state}`;
  // Without one, the two lines are read as one run-on name.
  pin.setAttribute("aria-label", `${truck}, ${label}`);
  for (const text of [truck, label]) {
    const line = document.createElement("span");
    line.textContent = text;
    pin.append(line);
  }
  return pin;
}

/** Draws the map and hands it to `ready`. Never rejects. */
async function loadMap(/** @type {any} */ page, /** @type {any} */ ready) {
  const { box, note, fetch, loadLibrary, paths, unavailable } = page;
  const getJson = async (/** @type {string} */ path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  };
  let map;
  try {
    note.textContent = "Loading the map…";
    const [library, style, ...data] = await Promise.all([
      loadLibrary(),
      ...["/map/style.json", ...paths].map(getJson),
    ]);
    box.hidden = false; // before the map is made, so that it has a size
    map = new library.Map({ container: box, style, attributionControl: { compact: false } });
    await new Promise((resolve, reject) => {
      map.on("load", resolve);
      map.on("error", reject); // after `load`, this changes nothing
    });
    note.hidden = true;
    ready(map, library, data);
  } catch (error) {
    console.error(error);
    map?.remove();
    box.hidden = true;
    note.hidden = false;
    note.textContent = unavailable;
  }
}

/** The public map, with a pin for each stop. */
export async function startMap(/** @type {any} */ { createPin, ...page }) {
  const pins = (
    /** @type {any} */ map,
    /** @type {any} */ { Marker },
    /** @type {any[]} */ [data],
  ) => {
    for (const { geometry, properties } of data.features) {
      new Marker({ element: createPin(properties) }).setLngLat(geometry.coordinates).addTo(map);
    }
  };
  await loadMap({ ...page, paths: ["/api/map"], unavailable: UNAVAILABLE }, pins);
}

/** The owner's map: a tap sets one pin and fills `lat` and `lon`, which `fields` then hides. */
export async function startPicker(/** @type {any} */ { fields, lat, lon, ...page }) {
  const picker = (/** @type {any} */ map, /** @type {any} */ { Marker }) => {
    /** @type {any} */
    let pin;
    const setPin = () => {
      const at = [Number(lon.value), Number(lat.value)];
      // The map throws on a latitude past a pole, and a typed one can be anything.
      if (!lat.value || !lon.value || !at.every(Number.isFinite) || Math.abs(at[1] ?? 0) > 90)
        return;
      pin?.remove();
      pin = new Marker().setLngLat(at).addTo(map);
    };
    setPin();
    map.on("click", (/** @type {any} */ { lngLat }) => {
      lat.value = lngLat.lat.toFixed(5);
      lon.value = lngLat.lng.toFixed(5);
      setPin();
    });
    fields.hidden = true;
  };
  const unavailable = "The map is unavailable. Type the latitude and longitude.";
  await loadMap({ ...page, paths: [], unavailable }, picker);
}

if (typeof document !== "undefined") {
  const byId = (/** @type {string} */ id) => document.getElementById(id);
  const page = {
    box: byId("map"),
    note: byId("map-note"),
    fetch,
    loadLibrary: async () => {
      const library = await import(/* @vite-ignore */ "/vendor/maplibre-gl.mjs");
      library.addProtocol("pmtiles", new pmtiles.Protocol().tile);
      return library;
    },
  };
  const fields = byId("point"); // only the schedule pages have it
  if (fields) startPicker({ ...page, fields, lat: byId("lat"), lon: byId("lon") });
  else {
    startMap({ ...page, createPin: (/** @type {any} */ stop) => createPin(document, stop) });
  }
}
