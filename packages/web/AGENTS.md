# packages/web

The website and its server: `docs/specs/live-map.md`, and `docs/specs/deploy.md` for putting it online (slices 1 and 2: a container image, `GET /healthz`, a clean stop, the visitor's address behind a proxy, and no start with unsafe settings). Slice 3 adds the cluster files and their runbook, `deploy/k8s/`; slice 4 the hourly backup and `/privacy`. Built so far: slices 1, 9, 10, 2, 3, 4, 5, 11, 6, 7 and 8: a public map and list of open and coming stops, owner sign-in, truck sign-up with approval, the owner's schedule with check-in and the other one-tap buttons and weekly repeats, and "Not here" reports.

## Commands

```sh
pnpm --filter @ai-bootstrap/web sample    # replace the sample trucks (times relative to now)
pnpm --filter @ai-bootstrap/web dev       # serve port 3000 on all interfaces (for a phone), restarting on changes
pnpm --filter @ai-bootstrap/web start     # serve without watching
pnpm --filter @ai-bootstrap/web test      # unit tests (also run by pnpm check)
pnpm --filter @ai-bootstrap/web test:e2e  # starts the real server; builds and runs the image (needs Docker)
docker build --file packages/web/Dockerfile --tag food-truck-app .  # from the repository root
```

Settings (environment): `DATABASE_PATH` (default `data/food-truck-map.db`, not committed), `HOST` (`127.0.0.1`; `dev` sets `0.0.0.0`), `PORT` (`3000`), `MAP_FILE` (default `map/map.pmtiles`, the committed map of the launch area; if the file is missing the page shows only the list). An empty setting counts as unset, and a refused start names the setting, never its value.

`CLIENT_IP_HEADER` names the header that holds the visitor's address, such as `CF-Connecting-IP`. Unset, the socket's address counts. Set it only when nothing but the trusted proxy can reach the site: anyone else who connects can write any address in it. Requests with the header missing or invalid share one count.

`test:e2e` uses an image already built if `IMAGE` names it. The image listens on port 3000 and keeps the database in `/data`, as user 1000. `.github/workflows/release.yml` tests it and, from `main`, publishes it to `ghcr.io/sam-bush-projects/food-truck-app`, tagged with the commit.

Sign-in settings, never printed: `PUBLIC_URL` (default `http://localhost:<port>`; links use it, and posts from another origin get 403); `SMTP_URL` and `MAIL_FROM` (without `SMTP_URL` mail goes to the terminal); `HASH_KEY` (random each start when unset, which restarts the per-network limit). An `https:` `PUBLIC_URL` refuses to start without `HASH_KEY` or an `smtps:` `SMTP_URL`, and adds `Strict-Transport-Security` for its host alone.

`ADMIN_EMAIL`, never printed: the account with this address approves trucks, at `/approvals`. Unset, nobody can; a value that isn't one address stops the server from starting. `CONTACT_EMAIL`, with the same check, is shown to everyone on `/privacy`.

## Map

| Path                      | What it is                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/stop-state.ts`       | Domain: `stopState()`, the one rule for `planned`, `open`, `back-soon`, `unconfirmed`, `ended`. |
| `src/public-stops.ts`     | `publicStops()`: the only public query (approved, not ended or left, no email).                 |
| `src/public-page.ts`      | HTML for `GET /`: the map box and the two lists, with card ids.                                 |
| `src/app.ts`              | `createApp()`: the routes, from the database, clock and settings.                               |
| `src/denver-time.ts`      | How times are shown, and `datetime-local` values in Denver time.                                |
| `src/map-data.ts`         | `mapData()`: the pins as GeoJSON, for `GET /api/map`.                                           |
| `src/map-style.ts`        | `mapStyle()`: the MapLibre style, with no outside fonts or icons.                               |
| `src/map-routes.ts`       | The map script, the libraries (named files), the style and the tiles.                           |
| `public/map.js`           | Browser script: pins, point picker, refresh, copy button.                                       |
| `src/security-headers.ts` | The Content-Security-Policy (this site only) and, with `https`, HSTS.                           |
| `src/rate-limit.ts`       | `rateLimit()`: requests a minute per address: 300, map files 3,000.                             |
| `src/server.ts`           | Listens, and stops cleanly on `SIGTERM`.                                                        |
| `src/settings.ts`         | `readSettings()`: the settings from the environment, refusing unsafe ones.                      |
| `src/client-address.ts`   | `clientAddressFrom()`: the socket's address, or the one in `CLIENT_IP_HEADER`.                  |
| `Dockerfile`              | The image; `Dockerfile.dockerignore` lists what goes in.                                        |
| `src/db.ts`               | SQLite (`node:sqlite`): migrations and inserts.                                                 |
| `src/auth/`               | Sign-in: links, sessions, `sameSiteOnly()`, routes and pages.                                   |
| `src/auth/account.ts`     | `deleteAccount()`: an owner's account and every row of theirs, for `/account/delete`.           |
| `src/truck.ts`            | Domain: sign-up field rules and approval. Writes a truck's status.                              |
| `src/truck-routes.ts`     | `/my-truck` and `/approvals`, with `owner-page.ts`, `approval-page.ts`.                         |
| `src/schedule.ts`         | Domain: launch area, stop rules (times, 16 h, overlap), cancel.                                 |
| `src/schedule-routes.ts`  | `/schedule`, with `schedule-page.ts`.                                                           |
| `src/repeat.ts`           | Domain: weekly repeats: save, add the next 4 dates (`topUp()`), stop.                           |
| `src/hourly.ts`           | `hourly()`: the server's hourly runs.                                                           |
| `src/check-in.ts`         | Domain: `taps()`, which buttons fit a stop, and `tap()`.                                        |
| `src/not-here.ts`         | Domain: "Not here" reports: count once, ask the owner, clear, delete after 23 h.                |
| `src/not-here-routes.ts`  | `/stops/:id/not-here`, with `not-here-page.ts`.                                                 |
| `src/backup.ts`           | `backUp()`: a copy without the private tables. `backup-job.ts`: the hourly job on the cluster.  |
| `src/privacy-page.ts`     | `/privacy`: what is kept, for how long and where.                                               |
| `src/mailer.ts`           | `smtpMailer()` and `printMail`. `network-hash.ts`: keyed address hash.                          |
| `src/sample.ts`           | `addSampleData()` and the `sample` command.                                                     |

## Specs

- `docs/specs/live-map.md` → `test/stop-state.test.ts` (AC-1, AC-2), `test/public-stops.test.ts` (AC-3), `test/rate-limit.test.ts` (rate limit), `test/server.e2e.test.ts` (AC-4), `test/map-data.test.ts` (AC-5), `test/public-page.test.ts` (AC-6), `test/map-fallback.test.ts` (AC-7), `test/sign-in.test.ts` (AC-9 to AC-11), `test/session.test.ts` (AC-12, AC-13), `test/truck-signup.test.ts` (AC-14), `test/approval.test.ts` (AC-15, AC-16), `test/schedule.test.ts` (AC-17 to AC-19), `test/repeat.test.ts` (AC-20, AC-21), `test/check-in.test.ts` (AC-22 to AC-24), `test/owner-page.test.ts` (AC-25), `test/not-here.test.ts` (AC-26 to AC-29); AC-8 is a live procedure
- `docs/specs/deploy.md` → `test/image.e2e.test.ts` (AC-1), `test/health.test.ts` (AC-2), `test/server.e2e.test.ts` (AC-3, AC-6), `test/client-address.test.ts` (AC-4), `test/public-page.test.ts` (AC-5), `test/backup.test.ts` (AC-12), `packages/harness/test/backup-job.test.ts` (AC-13), `test/privacy.test.ts` (AC-14), `test/account-deletion.test.ts` (AC-20); others are in the spec

## Gotchas

- A new table with private or short-lived rows must be emptied in `src/backup.ts`. Keep `/privacy` true when what is stored changes.
- A new table with an owner's rows must be handled in `src/auth/account.ts`.
- An insert into `accounts`, `trucks`, `stops` or `repeats` gives its id from `newId()` (`src/db.ts`): SQLite reuses a deleted highest one.
- A new folder that the server reads needs a `COPY` in `Dockerfile` and a `!` line in `Dockerfile.dockerignore`.
- A cancelled stop stays in the table with `cancelled_at` set: every stop query must leave it out.
- Each weekly date is an ordinary stop with `repeat_id` and `repeat_date`, which stays when the date is moved. A cancelled date's row keeps `topUp()` from adding it again: never delete it.
- A left stop (`left_at`) is `ended` to customers, but stays on the owner's schedule until its end, and `overlapping()` leaves it out, except for `topUp()`: a skipped date mustn't appear when the owner leaves.
- `/` must keep its lists inside `#stops`: an open page replaces that element each minute, and reads `/` and `/api/map`, which count towards the 300 requests.
- `Temporal` needs `ESNext.Temporal` in this package's `tsconfig.json`.
- Node runs the TypeScript in `src/` by stripping types: relative imports end in `.ts`, and no enums, namespaces, parameter properties or JSX.
- Migrations in `src/db.ts` are append only.
- `node:sqlite` is a release candidate: keep its setup in `src/db.ts`.
- The map libraries are served from `node_modules` by file name. An upgrade that renames or splits a file needs `src/map-routes.ts` changed.
- Build HTML with `html` from `hono/html`, which escapes values. A truck's `link` is untrusted: only `http(s)` may become an `href`.
- Behind a tunnel or proxy without `CLIENT_IP_HEADER`, every visitor shares the socket's address: one count of requests and of the 20 sign-in links an hour, and a stop never gets 2 "Not here" reports.
- The session cookie is `Secure`: it works on `http://localhost`, but not on a phone over plain http.
- `Referrer-Policy` is `same-origin`: with `no-referrer`, browsers send `Origin: null` on our own forms, and each gets 403. So browse at the `PUBLIC_URL` origin, not another spelling such as `127.0.0.1` for `localhost`.
- With an `http:` `PUBLIC_URL`, an unset `HASH_KEY` changes at each start, so one visitor without the cookie could count twice.
