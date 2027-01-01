// Draws the map above the list. If anything fails before it loads, the list is all that shows.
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

/** Never rejects. */
export async function startMap(/** @type {any} */ { box, note, fetch, loadLibrary, createPin }) {
  const getJson = async (/** @type {string} */ path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  };
  let map;
  try {
    note.textContent = "Loading the map…";
    const [style, data, { Map: MapView, Marker }] = await Promise.all([
      getJson("/map/style.json"),
      getJson("/api/map"),
      loadLibrary(),
    ]);
    box.hidden = false; // before the map is made, so that it has a size
    map = new MapView({ container: box, style, attributionControl: { compact: false } });
    await new Promise((resolve, reject) => {
      map.on("load", resolve);
      map.on("error", reject); // after `load`, this changes nothing
    });
    note.hidden = true;
    for (const { geometry, properties } of data.features) {
      new Marker({ element: createPin(properties) }).setLngLat(geometry.coordinates).addTo(map);
    }
  } catch (error) {
    console.error(error);
    map?.remove();
    box.hidden = true;
    note.hidden = false;
    note.textContent = UNAVAILABLE;
  }
}

if (typeof document !== "undefined") {
  startMap({
    box: document.getElementById("map"),
    note: document.getElementById("map-note"),
    fetch,
    loadLibrary: async () => {
      const library = await import(/* @vite-ignore */ "/vendor/maplibre-gl.mjs");
      library.addProtocol("pmtiles", new pmtiles.Protocol().tile);
      return library;
    },
    createPin: (/** @type {any} */ properties) => createPin(document, properties),
  });
}
