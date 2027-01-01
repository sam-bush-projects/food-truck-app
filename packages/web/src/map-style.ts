// The MapLibre style. We host no fonts or icons: labels use the visitor's fonts, and icons are dropped.
import { layers, namedFlavor } from "@protomaps/basemaps";

const ATTRIBUTION = '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';

export function mapStyle() {
  const drawn = layers("protomaps", namedFlavor("light"), { lang: "en" }).flatMap(
    (layer): object[] => {
      if (layer.id === "pois" || layer.id === "roads_shields") return [];
      if (layer.type !== "symbol") return [layer];
      const layout = { ...layer.layout };
      delete layout["icon-image"];
      return layout["text-field"] ? [{ ...layer, layout }] : [];
    },
  );
  return {
    version: 8,
    center: [-111.69, 40.255],
    zoom: 11,
    sources: {
      protomaps: { type: "vector", url: "pmtiles:///map/tiles.pmtiles", attribution: ATTRIBUTION },
    },
    layers: drawn,
  };
}
