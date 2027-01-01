# packages/web

The website and its server: `docs/specs/live-map.md`. Built so far: slice 1, the stop rules, the database and `GET /api/stops`. No page or server process yet: slice 9.

## Commands

```sh
pnpm --filter @ai-bootstrap/web test  # unit tests (also run by pnpm check)
```

## Map

| Path                  | What it is                                                              |
| --------------------- | ----------------------------------------------------------------------- |
| `src/stop-state.ts`   | Domain: `stopState()`, the one rule for `planned`, `open` and `ended`.  |
| `src/public-stops.ts` | `publicStops()`: the only public query (approved, not ended, no email). |
| `src/app.ts`          | `createApp({ db, now, clientAddress? })`: the routes.                   |
| `src/rate-limit.ts`   | `rateLimit()`: 300 requests a minute per address, for public routes.    |
| `src/db.ts`           | SQLite (`node:sqlite`): migrations and inserts.                         |

## Specs

- `docs/specs/live-map.md` → `test/stop-state.test.ts` (AC-1, AC-2), `test/public-stops.test.ts` (AC-3), `test/rate-limit.test.ts` (rate limit)

## Gotchas

- Node runs the TypeScript in `src/` by stripping types: relative imports end in `.ts`, and no enums, namespaces, parameter properties or JSX.
- Migrations in `src/db.ts` are append only.
- `node:sqlite` is a release candidate: keep its setup in `src/db.ts`.
