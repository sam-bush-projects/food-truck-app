// The map's pins as GeoJSON, built from the public stops.
import { clock, day } from "./denver-time.ts";
import type { PublicStop } from "./public-stops.ts";
import { isLate } from "./stop-state.ts";

function label(stop: PublicStop, now: number): string {
  if (stop.state === "open") return `Until ${clock.format(stop.endsAt)}`;
  if (stop.state === "unconfirmed") return "Not confirmed";
  if (stop.backSoonUntil) return `Back about ${clock.format(stop.backSoonUntil)}`;
  if (isLate(stop, now)) return "Not here yet";
  return `${day(stop.startsAt, now)} ${clock.format(stop.startsAt)}`;
}

export function mapData(stops: PublicStop[], now: number) {
  return {
    type: "FeatureCollection",
    features: stops.map((stop) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [stop.lon, stop.lat] },
      properties: { id: stop.id, truck: stop.truck, state: stop.state, label: label(stop, now) },
    })),
  };
}
