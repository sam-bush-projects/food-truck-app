// Draws the public map, or the owner's map for choosing a point. If anything fails before it
// loads, the page works without it. Also keeps an open page up to date and copies the owner's post.
/* global document, pmtiles, DOMParser */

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

/**
 * The public map, with a pin for each stop. Returns the function that takes newer pin data,
 * which does nothing without a map.
 */
export async function startMap(/** @type {any} */ { createPin, ...page }) {
  let setPins = /** @type {(data: any) => void} */ (() => {});
  const pins = (
    /** @type {any} */ map,
    /** @type {any} */ { Marker },
    /** @type {any[]} */ [first],
  ) => {
    let drawn = "";
    /** @type {any[]} */
    let markers = [];
    const draw = (/** @type {any} */ data) => {
      if (drawn === JSON.stringify(data)) return;
      drawn = JSON.stringify(data);
      for (const marker of markers) marker.remove();
      markers = data.features.map((/** @type {any} */ { geometry, properties }) =>
        new Marker({ element: createPin(properties) }).setLngLat(geometry.coordinates).addTo(map),
      );
    };
    draw(first);
    setPins = draw;
  };
  await loadMap({ ...page, paths: ["/api/map"], unavailable: UNAVAILABLE }, pins);
  return setPins;
}

/**
 * Brings `list`, read from `path`, and any pins up to date together, or changes neither and
 * says so.
 */
export async function refresh(/** @type {any} */ page) {
  const { fetch, parse, list, stale, setPins, path = "/" } = page;
  const get = async (/** @type {string} */ path) => {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response;
  };
  try {
    const [text, data] = await Promise.all([
      get(path).then((response) => response.text()),
      setPins && get("/api/map").then((response) => response.json()),
    ]);
    const { innerHTML } = parse(text);
    // Left alone when nothing changed, so that a reader's place isn't lost.
    if (list.innerHTML !== innerHTML) list.innerHTML = innerHTML;
    setPins?.(data);
    stale.hidden = true;
  } catch (error) {
    console.error(error);
    stale.hidden = false;
  }
}

/**
 * The owner's map: a tap sets one pin and fills `lat` and `lon`, which `fields` then hides.
 * `typeButton` shows them again, for choosing the point without a tap.
 */
export async function startPicker(/** @type {any} */ { fields, lat, lon, typeButton, ...page }) {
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
    typeButton.hidden = false;
    fields.addEventListener("change", setPin);
    typeButton.addEventListener("click", () => {
      fields.hidden = false;
      typeButton.hidden = true;
      lat.focus();
    });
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
  if (fields) {
    const [lat, lon, typeButton] = [byId("lat"), byId("lon"), byId("type-point")];
    startPicker({ ...page, fields, lat, lon, typeButton });
  }
  // The public page's lists, or the question on the owner's schedule.
  const list = byId("stops") ?? byId("asked");
  if (list) {
    let path = "/schedule";
    /** @type {((data: any) => void) | undefined} */
    let setPins;
    if (list.id === "stops") {
      const map = startMap({
        ...page,
        createPin: (/** @type {any} */ stop) => createPin(document, stop),
      });
      path = "/";
      setPins = (data) => map.then((draw) => draw(data));
    }
    const update = () => {
      if (document.visibilityState !== "visible") return;
      refresh({
        // Given up on before the next one starts.
        fetch: (/** @type {string} */ url) => fetch(url, { signal: AbortSignal.timeout(30_000) }),
        parse: (/** @type {string} */ text) =>
          new DOMParser().parseFromString(text, "text/html").getElementById(list.id),
        list,
        stale: byId("stale"),
        path,
        setPins,
      });
    };
    setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
  }
  for (const button of document.querySelectorAll("button")) {
    const text = /** @type {any} */ (byId(button.dataset["copy"] ?? ""));
    // Browsers offer the clipboard only over HTTPS and on localhost.
    if (!text || !navigator.clipboard) continue;
    button.hidden = false;
    button.addEventListener("click", () => {
      navigator.clipboard.writeText(text.value).then(
        () => (button.textContent = "Copied"),
        () => text.select(),
      );
    });
  }
}
