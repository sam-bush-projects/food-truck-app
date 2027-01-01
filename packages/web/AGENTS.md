# packages/web

The website and its server: `docs/specs/live-map.md`. Built so far: slices 1, 9 and 10, a public list of open and coming stops.

## Commands

```sh
pnpm --filter @ai-bootstrap/web sample    # replace the sample trucks (times relative to now)
pnpm --filter @ai-bootstrap/web dev       # serve http://127.0.0.1:3000, restarting on changes
pnpm --filter @ai-bootstrap/web start     # serve without watching
pnpm --filter @ai-bootstrap/web test      # unit tests (also run by pnpm check)
pnpm --filter @ai-bootstrap/web test:e2e  # starts the real server
```

Settings (environment): `DATABASE_PATH` (default `data/food-truck-map.db`, not committed), `HOST` (`127.0.0.1`), `PORT` (`3000`).

## Map

| Path                      | What it is                                                              |
| ------------------------- | ----------------------------------------------------------------------- |
| `src/stop-state.ts`       | Domain: `stopState()`, the one rule for `planned`, `open` and `ended`.  |
| `src/public-stops.ts`     | `publicStops()`: the only public query (approved, not ended, no email). |
| `src/public-page.ts`      | HTML for `GET /`: "Open now" and "Coming later", Denver times.          |
| `src/app.ts`              | `createApp({ db, now, clientAddress? })`: the routes.                   |
| `src/rate-limit.ts`       | `rateLimit()`: 300 requests a minute per address, for public routes.    |
| `src/security-headers.ts` | The Content-Security-Policy: this site only.                            |
| `src/server.ts`           | Reads the settings and listens.                                         |
| `src/db.ts`               | SQLite (`node:sqlite`): migrations and inserts.                         |
| `src/sample.ts`           | `addSampleData()` and the `sample` command.                             |

## Specs

- `docs/specs/live-map.md` → `test/stop-state.test.ts` (AC-1, AC-2), `test/public-stops.test.ts` (AC-3), `test/rate-limit.test.ts` (rate limit), `test/server.e2e.test.ts` (AC-4), `test/public-page.test.ts` (AC-6)

## Gotchas

- Node runs the TypeScript in `src/` by stripping types: relative imports end in `.ts`, and no enums, namespaces, parameter properties or JSX.
- Migrations in `src/db.ts` are append only.
- `node:sqlite` is a release candidate: keep its setup in `src/db.ts`.
- Build HTML with `html` from `hono/html`, which escapes values. A truck's `link` is untrusted: only `http(s)` may become an `href`.
- The request limit counts by socket address. Behind a tunnel or proxy every visitor can share one: the `deploy` spec must take the real address from a header it trusts.
