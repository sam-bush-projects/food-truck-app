# packages/web

The website and its server: `docs/specs/live-map.md`. Built so far: slices 1, 9, 10 and 2, a public map and list of open and coming stops.

## Commands

```sh
pnpm --filter @ai-bootstrap/web sample    # replace the sample trucks (times relative to now)
pnpm --filter @ai-bootstrap/web dev       # serve port 3000 on all interfaces (for a phone), restarting on changes
pnpm --filter @ai-bootstrap/web start     # serve without watching
pnpm --filter @ai-bootstrap/web test      # unit tests (also run by pnpm check)
pnpm --filter @ai-bootstrap/web test:e2e  # starts the real server
```

Settings (environment): `DATABASE_PATH` (default `data/food-truck-map.db`, not committed), `HOST` (`127.0.0.1`; `dev` sets `0.0.0.0`), `PORT` (`3000`), `MAP_FILE` (default `data/map.pmtiles`, not committed; without it the page shows only the list).

## Map

| Path                      | What it is                                                              |
| ------------------------- | ----------------------------------------------------------------------- |
| `src/stop-state.ts`       | Domain: `stopState()`, the one rule for `planned`, `open` and `ended`.  |
| `src/public-stops.ts`     | `publicStops()`: the only public query (approved, not ended, no email). |
| `src/public-page.ts`      | HTML for `GET /`: the map box and the two lists, with card ids.         |
| `src/app.ts`              | `createApp({ db, now, clientAddress?, mapFile? })`: the routes.         |
| `src/denver-time.ts`      | How times are shown.                                                    |
| `src/map-data.ts`         | `mapData()`: the pins as GeoJSON, for `GET /api/map`.                   |
| `src/map-style.ts`        | `mapStyle()`: the MapLibre style, with no outside fonts or icons.       |
| `src/map-routes.ts`       | The map script, the libraries (named files), the style and the tiles.   |
| `public/map.js`           | Browser script: draws the map and pins, or leaves only the list.        |
| `src/security-headers.ts` | The Content-Security-Policy: this site only.                            |
| `src/rate-limit.ts`       | `rateLimit()`: requests a minute per address: 300, map files 3,000.     |
| `src/server.ts`           | Reads the settings and listens.                                         |
| `src/db.ts`               | SQLite (`node:sqlite`): migrations and inserts.                         |
| `src/sample.ts`           | `addSampleData()` and the `sample` command.                             |

## Specs

- `docs/specs/live-map.md` → `test/stop-state.test.ts` (AC-1, AC-2), `test/public-stops.test.ts` (AC-3), `test/rate-limit.test.ts` (rate limit), `test/server.e2e.test.ts` (AC-4), `test/map-data.test.ts` (AC-5), `test/public-page.test.ts` (AC-6), `test/map-fallback.test.ts` (AC-7); AC-8 is a live procedure

## Gotchas

- Node runs the TypeScript in `src/` by stripping types: relative imports end in `.ts`, and no enums, namespaces, parameter properties or JSX.
- Migrations in `src/db.ts` are append only.
- `node:sqlite` is a release candidate: keep its setup in `src/db.ts`.
- The map libraries are served from `node_modules` by file name. An upgrade that renames or splits a file needs `src/map-routes.ts` changed.
- Build HTML with `html` from `hono/html`, which escapes values. A truck's `link` is untrusted: only `http(s)` may become an `href`.
- The request limit counts by socket address. Behind a tunnel or proxy every visitor can share one: the `deploy` spec must take the real address from a header it trusts.
