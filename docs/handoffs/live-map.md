---
spec: docs/specs/live-map.md
---

# live-map: handoff

## Plan

Reviewed 2027-01-01 by the main session.

All source is in `packages/web/src/`, all tests in `packages/web/test/` inside `describe('live-map')`. Unit tests call `createApp(...).request(...)` with an in-memory database and a fixed clock. They open no sockets.

### AC → test map

| AC    | Tier | Test file              | What it proves                                                                          |
| ----- | ---- | ---------------------- | --------------------------------------------------------------------------------------- |
| AC-1  | unit | `stop-state.test.ts`   | no check-in: planned until the end, then ended                                          |
| AC-2  | unit | `stop-state.test.ts`   | checked in: open from check-in to 13:59, ended at 14:00                                 |
| AC-3  | unit | `public-stops.test.ts` | `GET /api/stops` returns only an approved truck's open and planned stops, with no email |
| AC-4  | e2e  | `server.e2e.test.ts`   | after the sample command, the page and the same stops survive a restart                 |
| AC-5  | unit | `map-data.test.ts`     | each visible stop is one point with truck, label and state; ended stops are missing     |
| AC-6  | unit | `public-page.test.ts`  | scripts, map data, fonts and images only from the site                                  |
| AC-7  | unit | `map-fallback.test.ts` | a missing map file, or a map that fails to start, keeps the list and says so            |
| AC-8  | live | recorded in the spec   | human procedure, after slice 2 merges                                                   |
| AC-9  | unit | `sign-in.test.ts`      | same reply with or without an account; one email                                        |
| AC-10 | unit | `sign-in.test.ts`      | a link works once, within 15 minutes; opening it does not use it up                     |
| AC-11 | unit | `sign-in.test.ts`      | the 6th link per address, or 21st per network address, gives 429 and no email           |
| AC-12 | unit | `session.test.ts`      | cookie flags, 30 days, only hashes stored, sign-out ends the session                    |
| AC-13 | unit | `session.test.ts`      | another Origin gives 403 and changes nothing                                            |
| AC-14 | unit | `truck-signup.test.ts` | a valid truck waits for approval; each bad field gives 400 and is named (`it.each`)     |
| AC-15 | unit | `approval.test.ts`     | approving shows the stop publicly; refusing never does                                  |
| AC-16 | unit | `approval.test.ts`     | an owner who is not the approver gets 403                                               |
| AC-17 | unit | `schedule.test.ts`     | a posted stop shows in the owner's schedule as planned                                  |
| AC-18 | unit | `schedule.test.ts`     | each bad stop gives 400 with the reason and saves nothing (`it.each`)                   |
| AC-19 | unit | `schedule.test.ts`     | another truck's stop gives 404 and is unchanged; cancelling your own removes it         |
| AC-20 | unit | `repeat.test.ts`       | the next 4 Wednesdays show at 17:00 Denver time, across a clock change                  |
| AC-21 | unit | `repeat.test.ts`       | cancel one date, or stop the repeat                                                     |
| AC-22 | unit | `check-in.test.ts`     | "We're here" opens today's stop, even early; a second open stop gives 400               |
| AC-23 | unit | `check-in.test.ts`     | add 30 minutes; a left stop is gone and can be put back until its end                   |
| AC-24 | unit | `check-in.test.ts`     | back-soon shows a time 20 minutes ahead and lasts until "We're back" or the end         |
| AC-25 | unit | `owner-page.test.ts`   | an open stop shows a post with its place and end time                                   |
| AC-26 | unit | `not-here.test.ts`     | 2 visitors' reports ask the owner; the pin still says open                              |
| AC-27 | unit | `not-here.test.ts`     | 10 minutes unanswered gives unconfirmed, still listed; "still here" clears it           |
| AC-28 | unit | `not-here.test.ts`     | repeats, and a cleared cookie from the same address, count once                         |
| AC-29 | unit | `not-here.test.ts`     | only a keyed hash is stored; ended stops' reports go within a day                       |

### Invariants

| Invariant                                            | Module                                   | Slices     |
| ---------------------------------------------------- | ---------------------------------------- | ---------- |
| Stop state                                           | `stop-state.ts`                          | 1, 6, 7    |
| What the public sees (approved, not ended, no email) | `public-stops.ts`, the only public query | 1, 2, 4, 7 |
| Link and session lifetimes, hashes, rate limits      | `auth/sign-in.ts`, `auth/session.ts`     | 3          |
| Who may do what                                      | `auth/access.ts`                         | 3 to 8     |
| Truck status                                         | `truck.ts`                               | 4          |
| Stop rules (times, 16 h, overlap, launch area)       | `schedule.ts`                            | 5, 6, 8    |
| Denver time                                          | `denver-time.ts`                         | 5, 6, 8    |
| Report counting and clearing                         | `not-here.ts`                            | 7          |

### Slices 1 and 9: walking skeleton (AC-1 to AC-4)

Planned as one slice. Built whole, it measured 683 core lines, over the cap of 600, so it is split in two:

- **1 (AC-1 to AC-3):** the package, `stop-state.ts`, `db.ts`, `public-stops.ts`, `app.ts` with `GET /api/stops`.
- **9 (AC-4), built second, before slice 2:** `public-page.ts`, `GET /`, `server.ts`, `sample.ts`, `databasePath()` in `db.ts`, the e2e test and config, `@hono/node-server`, the other scripts, and `packages/web/data/` in `.gitignore`.

Slice 1 also has `rate-limit.ts`: 300 requests a minute per address on `GET /api/stops`. In slice 9, `server.ts` passes the socket's address as `clientAddress`, and `GET /` gets the same limit. Behind the tunnel every visitor can share one socket address, so the `deploy` spec must supply the real one from a header it trusts.

The text below covers both.

Node runs the TypeScript by stripping types. `tsconfig.json` adds `allowImportingTsExtensions` and `erasableSyntaxOnly`. Relative imports in `src/` end in `.ts`. No enums, parameter properties, namespaces or JSX. HTML uses the `html` template from `hono/html`, which escapes values.

Red, by `test-writer`, which also makes the package shell:

1. `package.json` with scripts `typecheck`, `test`, `test:e2e`, `dev`, `start` (`node src/server.ts`) and `sample` (`node src/sample.ts`). `hono` and `@hono/node-server` are run-time dependencies at exact versions.
2. `tsconfig.json`, `vitest.config.ts`, `vitest.e2e.config.ts` (30 s timeouts). Both vitest configs load the network guard.
3. `stop-state.test.ts`, `public-stops.test.ts`, `server.e2e.test.ts`.

Green, by `implementer`: `stop-state.ts`, `db.ts`, `public-stops.ts`, `public-page.ts`, `app.ts`, `server.ts`, `sample.ts`, and `packages/web/data/` in `.gitignore`.

Docs: `packages/web/AGENTS.md`; root `AGENTS.md` Status and Architecture map. Root `AGENTS.md` is about 20 bytes under its cap, so every addition needs a cut. Over 400 lines: shorten docs and markup, never tests.

```ts
// stop-state.ts: pure, all times in epoch ms
export type StopState = "planned" | "open" | "ended"; // slices 6 and 7 add the other two
export type StopTimes = { startsAt: number; endsAt: number; checkedInAt: number | null };
export function stopState(stop: StopTimes, now: number): StopState;
// now >= endsAt: ended. checkedInAt !== null && checkedInAt <= now: open. Else planned.

// db.ts
export function openDatabase(path: string): DatabaseSync; // creates the folder, runs migrations
export function addAccount(db: DatabaseSync, email: string): number;
export function addTruck(
  db: DatabaseSync,
  truck: {
    accountId: number;
    name: string;
    food: string;
    link: string;
    status: "waiting" | "approved" | "refused";
  },
): number;
export function addStop(
  db: DatabaseSync,
  stop: StopTimes & { truckId: number; place: string; lat: number; lon: number },
): number;

// public-stops.ts
export type PublicStop = {
  id: number;
  truck: string;
  food: string;
  place: string;
  lat: number;
  lon: number;
  startsAt: number;
  endsAt: number;
  state: Exclude<StopState, "ended">;
};
export function publicStops(db: DatabaseSync, now: number): PublicStop[]; // sorted by start

// app.ts: GET / and GET /api/stops, which returns { stops: PublicStop[] }
export function createApp(deps: { db: DatabaseSync; now: () => number }): Hono;

// sample.ts
export function addSampleData(db: DatabaseSync, now: number): void;
```

- **Database:** tables `accounts(id, email unique)`, `trucks(id, account_id unique, name, food, link, status)`, `stops(id, truck_id, place, lat, lon, starts_at, ends_at, checked_in_at)`. Migrations are an array of SQL strings applied by `PRAGMA user_version`; later slices append, never edit. WAL and a busy timeout are on.
- **Public query:** names each column, filters `approved` in SQL, and gets the state only from `stopState()`.
- **Page:** "Food Truck Map" is one constant. Times are in America/Denver with the weekday. Look: `/mnt/project-files/mockup/index.html` (red `#d9361f`, ink `#241a17`, open green `#00705f`, yellow `#ffd34d`).
- **Settings:** `DATABASE_PATH` (default `packages/web/data/food-truck-map.db`, resolved from the file), `PORT` (3000), `HOST` (`127.0.0.1`).
- **Sample command:** `pnpm --filter @ai-bootstrap/web sample`. In one transaction it replaces only accounts ending in `@sample.invalid`, with their trucks and stops. Times are relative to now. Invented trucks only: the repo is public.
- **E2e:** run the sample command with a temp `DATABASE_PATH`; spawn `process.execPath src/server.ts` with `PORT=0`; read `listening on http://127.0.0.1:<port>` from stdout; fetch; SIGTERM and await exit; start and fetch again. Don't assert an empty stderr.

### Golden slice: its own PR, after slice 9

Repoint the lines in root `AGENTS.md` to this spec, `stop-state.ts` (domain), `public-stops.ts` (handler), `public-stops.test.ts` (test) and `packages/web/AGENTS.md` (doc). Repoint only: keep `docs/examples/` and its test.

### Slices 10 and 2: the map (AC-5, AC-6, AC-7; AC-8 is live)

Planned as one slice. Built whole, it measured 625 core lines, over the cap of 600. So slice 10, built first, has `security-headers.ts` and its AC-6 test, and the card ids and "Directions" links. Slice 2 has the rest, and adds to the AC-6 test that the page and the map style load only from the site.

Planned 2027-01-01 by the main session, from the outline below. Checked against the packages: `maplibre-gl` 6 ships only ES modules, with its worker as a file next to it, so no CSP build is needed. Without a `glyphs` URL it draws labels with the visitor's own fonts, so we host no font files.

Red, by `test-writer` (keep the tests short: target 150 lines in all):

1. `test/map-data.test.ts` (AC-5): database, `publicStops()`, `mapData()`, and the same through `GET /api/map`. An open, a planned, a late planned and an ended stop.
2. `test/public-page.test.ts` (AC-6): the headers of `GET /` and of a 404. Every `src` and stylesheet `href` in the page is a path on the site. Plus one test that a stop's card has `id="stop-<id>"` and its "Directions" link.
3. `test/map-fallback.test.ts` (AC-7): with no map file, `GET /map/style.json` is 404 and `GET /` still lists the stops and holds the line "The map is unavailable"; `startMap()` with fakes, `it.each`: style 404, library import fails, `Map` constructor throws, `error` event before `load`. Each leaves the line visible and the box hidden. One test for success: the line is hidden, the box shown, one marker per point with `textContent`, never HTML. One test for the map file: with a temp file, a `Range` request gives 206 and the exact bytes.

Green, by `implementer`:

- `package.json`: `maplibre-gl` 6.23.1, `pmtiles` 4.5.0, `@protomaps/basemaps` 5.7.2, exact. `dev` becomes `HOST=0.0.0.0 node --watch src/server.ts`. `tsconfig.json`: `allowJs`, and `public` in `include`.
- `src/denver-time.ts`: the formatters and `times()`, moved from `public-page.ts`; slices 5, 6 and 8 add to it.
- `src/map-data.ts`: `mapData(stops: PublicStop[], now: number)` gives a GeoJSON `FeatureCollection`. Coordinates are `[lon, lat]`. Properties: `id`, `truck`, `state`, `label`. Labels: open "Until 2:00 PM", planned "Wed 5:00 PM", planned past its start "Not here yet".
- `src/map-style.ts`: `mapStyle()`, the MapLibre style: source `pmtiles:///map/tiles.pmtiles` with the attribution "© OpenStreetMap" linked to openstreetmap.org/copyright, `layers()` from basemaps with the light flavor and English, centre [-111.69, 40.255], zoom 11. We have no icons: drop symbol layers with no `text-field`, and `pois` and `roads_shields`, and delete `icon-image` from the rest.
- `src/map-routes.ts`: `GET /map.js`, `/vendor/…` (the library, its worker, its CSS, `pmtiles.js`: named files only, never a folder), `/map/style.json` (404 when the map file is missing) and `/map/tiles.pmtiles` (`serveStatic` from `@hono/node-server`, which answers range requests).
- `src/rate-limit.ts`: an optional limit, default 300. The map's files get their own count of 3,000 a minute, because one visitor panning the map makes many range requests. `GET /api/map` shares the page's count.
- `src/security-headers.ts`: `secureHeaders` from hono on every response. `default-src 'none'`; script, connect, worker, font `'self'`; img `'self' data: blob:` (the library's own button icons); style `'self' 'unsafe-inline'`; `base-uri` and `form-action` `'self'`; `frame-ancestors 'none'`. No `Strict-Transport-Security`: that is for the `deploy` spec.
- `public/map.js`: `startMap({ box, note, fetch, loadLibrary, createPin })`, plain JavaScript. The note says "Loading the map…", then hides on the map's `load`. Any failure before `load` removes the map, hides the box and shows "The map is unavailable. The list shows every stop." Pins are `Marker`s holding a link to `#stop-<id>`, filled with `textContent`. The attribution is never collapsed.
- `src/public-page.ts`: the map box (hidden) and the note above the lists, `id="stop-<id>"` and a "Directions" link (`https://www.google.com/maps/dir/?api=1&destination=<lat>,<lon>`) on each card, pin styles.
- `src/app.ts`, `src/server.ts`: `mapFile`, from the `MAP_FILE` setting, default `data/map.pmtiles`.

Docs: `packages/web/AGENTS.md`; `docs/setup.md` rows for the map file and AC-8.

### Slice 3: owner sign-in (AC-9 to AC-13)

Planned 2027-01-01 by the main session. Aim for 400 core lines; over 600, split the confirm step and sessions (AC-10, AC-12) from asking for a link.

- `db.ts`: append one migration: `sign_in_links(token_hash PRIMARY KEY, email, network_hash, created_at, used_at)` and `sessions(token_hash PRIMARY KEY, account_id, expires_at)`. `transaction()` returns what `work` returns.
- `auth/sign-in.ts` (domain): `requestLink()`, `linkEmail()` (reads, never uses up), `confirmLink()`. Both limits count link rows of the last rolling hour, so they survive a restart; refused asks add no row, and rows over an hour old go on the next ask. It never looks at `accounts`, so the reply can't depend on one. Confirming uses the link, finds or creates the account and starts the session in one transaction.
- `auth/session.ts` (domain): `hashToken()` (SHA-256 of a 32-byte random token), `startSession()`, `sessionAccount()`, `endSession()`. Fixed 30 days.
- `auth/access.ts`: `sameSiteOnly(publicUrl)`, on every request that isn't GET or HEAD, compared with `PUBLIC_URL`, never `Host`. A missing Origin is 403.
- `auth/routes.ts`, `auth/pages.ts`: plain HTML forms, no script. `GET /sign-in` (form, or "Signed in as" with a sign-out button), `POST /sign-in` (`email`), `GET /sign-in/confirm?token=` (button), `POST /sign-in/confirm` (`token`; 303 to `/sign-in`), `POST /sign-out` (303 to `/sign-in`). Errors are pages with a message: 400, 429, 503 when the mail can't be sent. They share the page's request limit and have a 10 KB body limit. The cookie is `__Host-session`.
- `network-hash.ts`: HMAC of `clientKey()` with `HASH_KEY` (random per start when unset).
- `mailer.ts`: `smtpMailer()` through `nodemailer` (it ships its own types). Without `SMTP_URL` the mail is printed to the terminal, and `server.ts` refuses to start if `PUBLIC_URL` is `https:`.
- `security-headers.ts`: `Referrer-Policy: same-origin`. With `no-referrer`, browsers send `Origin: null` on our own forms, and every one would get 403.
- `createApp` gains optional `publicUrl`, `sendMail`, `hashKey`.
- No link to `/sign-in` from the public page yet: slice 4 adds it, with something to do after signing in.

### Slice 4: truck sign-up and approval (AC-14 to AC-16)

Planned 2027-01-01 by the main session, from the outline. Aim for 400 core lines, tests included; the tests get at most 170.

Plain HTML forms, like slice 3. All four routes share the page's request limit, the 10 KB body limit and `no-store` with the sign-in pages. Not signed in is 401, a page with a link to `/sign-in`.

| Route                                     | Reply                                                                                                                                                                                                        |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /my-truck`                           | the form, or the truck's name and status: "Waiting for approval", "Approved", "Not approved"                                                                                                                 |
| `POST /my-truck` (`name`, `food`, `link`) | 303 to `/my-truck`. Bad field: 400, the form again with what was typed and a message per bad field, which starts with the field's label ("Name: …"). The account already has a truck, a refused one too: 400 |
| `GET /approvals`                          | waiting trucks only, oldest first: name, food, full link, two buttons. Not the approver: 403                                                                                                                 |
| `POST /approvals/:id/approve`, `/refuse`  | 303 to `/approvals`. Not the approver: 403. No such waiting truck, a decided one too: 404                                                                                                                    |

- `truck.ts` (domain, the only writer of a truck's status outside `sample.ts`): `signUpTruck()` checks the fields and inserts as `waiting`; `accountTruck()`; `waitingTrucks()`; `decideTruck(db, id, "approved" | "refused")`, one `UPDATE … WHERE status = 'waiting'`. No migration: the table has every column.
- Field rules: trim and turn runs of white space into one space. Name 1 to 60 characters, food 1 to 100 (a guess), each with a letter or a number. Link up to 300 characters (a guess), `http:` or `https:`, with no user name or password in it, because `https://instagram.com@evil.example` misleads the approver. Store `URL.href`.
- `auth/access.ts`: middleware for "signed in" (401) and "approver" (401, then 403). The approver is the account whose email equals `normalEmail(adminEmail)`. With no `ADMIN_EMAIL`, nobody is. `createApp` gains optional `adminEmail`. `server.ts` refuses to start on an `ADMIN_EMAIL` that isn't an address, without showing it.
- `owner-page.ts`, `approval-page.ts`: the HTML. The page frame in `auth/pages.ts` takes a title.
- `GET /sign-in`, signed in: adds a link to `/my-truck`, and to `/approvals` for the approver only. Confirming still goes to `/sign-in`.
- `public-page.ts`: a line with a link to `/sign-in` for truck owners.

Red, by `test-writer`: `truck-signup.test.ts` (AC-14: success, saved as waiting and shown so; `it.each` of bad fields, nothing saved; a second truck 400; signed out 401; HTML in a name is escaped) and `approval.test.ts` (AC-15: approve and refuse, seen through `GET /api/stops`; a decided truck can't be decided again; AC-16: another owner gets 403 on the list and on both decisions, signed out 401, no `ADMIN_EMAIL` 403, and the truck is unchanged). One assertion that the public page links to `/sign-in`. `test/helpers/owner.ts` gains an `adminEmail` and a `signIn(email)`.

Docs: `packages/web/AGENTS.md`; `docs/setup.md` (`ADMIN_EMAIL`).

### Slices 5 and 11: the owner's schedule (AC-17 to AC-19)

Planned 2027-01-01 by the main session, from the outline. Aim for 400 core lines, tests and docs included; the tests get at most 180. Built whole, it measured 670 core lines, over the cap of 600. So slice 5 is posting a stop (AC-17, AC-18), and slice 11, built next, is everything about `/schedule/:id` (AC-19): `cancelled_at`, `toDenver()`, and the change form. The text below covers both.

Plain HTML forms, private like slice 4 (`privatePages()`, `requireAccount()`). An account without a truck is sent to `/my-truck` (303) from every route.

| Route                                                       | Reply                                                                                                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /schedule`                                             | the truck's stops that aren't ended or cancelled, by start, each with its state, a "Change" link and a "Cancel" button; then the form |
| `POST /schedule` (`place`, `lat`, `lon`, `start`, `end`)    | 303 to `/schedule`. Bad: 400, the form again with what was typed and a message per problem, starting with its label ("End: …")        |
| `GET /schedule/:id`, `POST /schedule/:id` (the same fields) | the form filled in; saving is checked like a new stop, without comparing it with itself                                               |
| `POST /schedule/:id/cancel`                                 | 303 to `/schedule`                                                                                                                    |

Another truck's stop, an unknown, an ended or a cancelled one: 404 on all three `:id` routes. Changing an open stop: 400, because an open pin means the truck checked in at that place. Cancelling an open stop is allowed and takes the pin down.

- `schedule.ts` (domain): `LAUNCH_AREA`, `truckStops()`, `saveStop()` (new or changed), `cancelStop()`. Every query filters by truck. The check and the write are in one `transaction()`. Messages start with Place (1 to 100 characters, a guess, with a letter or a number, tidied like a truck's name: export `tidy` and `words` from `truck.ts`), Point, Start or End. Exactly 16 hours, a start in the past and back-to-back stops are allowed. The overlap message goes under Start and names the other stop.
- `db.ts`: append a migration, `ALTER TABLE stops ADD COLUMN cancelled_at INTEGER`. `public-stops.ts` leaves cancelled stops out.
- `denver-time.ts`: `fromDenver("2027-05-12T17:00")` gives epoch ms or `undefined`, `toDenver(ms)` the reverse, for `datetime-local` fields. Use `Temporal`, which Node 26 has (add `ESNext.Temporal` to `lib` in the web `tsconfig.json`), with its default for the hour a clock change skips or repeats. `times(stop, now)` and the map label add the date ("Wed, May 19") when the start is over 6 days ahead, so a weekday always means the next one.
- `schedule-page.ts`, `schedule-routes.ts`; `/my-truck` links to `/schedule`, except for a refused truck.
- **Choosing the point:** `public/map.js` gains `startPicker()`, sharing the loading code with `startMap()`. A tap on the map sets a pin and fills the `lat` and `lon` fields (5 decimals); a filled form starts with its pin. The two fields show until the map loads, and stay if it fails, so the form works without the map. They aren't `required`: a hidden empty field would block the form with no message.

Red, by `test-writer`: `schedule.test.ts` (the map above; AC-18 covers each reason plus the allowed limits, and the same rules on a change; AC-19 also covers ended, cancelled and open stops, signed out 401, and that a cancelled stop leaves `GET /api/stops`), one picker test for success and one for failure with the fakes of `map-fallback.test.ts` (move them to `test/helpers/` only if that is shorter), and a date a week ahead.

Docs: `packages/web/AGENTS.md`.

### Slice 6: check-in and the other one-tap buttons (AC-22 to AC-25)

Planned and built 2027-01-01 by the main session. The rules for each button are in `check-in.ts` and the spec's Decisions. The refresh of an open page ships here: without it a check-in or a leave never reaches it.

- `POST /schedule/:id/<action>`: 303 to `/schedule`, or 400 with the schedule and the reason at its top; 404 when `truckStops()` doesn't list the stop. `taps()` decides both the buttons shown and the taps accepted.
- A left stop has the state `ended`, but `truckStops()` lists it until its end.
- `refresh()` in `public/map.js` changes the list and the pins together, or neither and shows `#stale`.

### Slice 7: "Not here" reports (AC-26 to AC-29)

Planned 2027-01-01 by the main session, from the outline. Aim for 400 core lines, tests and docs included; the tests get at most 170.

- `db.ts`: append a migration: `stops.asked_at INTEGER`, and `not_here_reports(stop_id REFERENCES stops (id) ON DELETE CASCADE, visitor_hash, network_hash, created_at)`, unique on `(stop_id, visitor_hash)` and on `(stop_id, network_hash)`. So a report is new only if its cookie and its network hash are both new (`ON CONFLICT DO NOTHING`).
- `stop-state.ts`: the state `unconfirmed` and `askedAt?: number | null`. Open, and 10 minutes or more after `askedAt`: `unconfirmed`. `isHere(state)`: `open`, `back-soon` or `unconfirmed`. Every `state === "open"` elsewhere is checked against the new state.
- `not-here.ts` (domain): `reportable(db, id, now)`, the stop from `publicStops()` if it is `open` or `unconfirmed`; `addReport(db, { stopId, visitor, network, now })`, which sets `asked_at` with the 2nd report, once; `clearReports(db, stopId)`, which also empties `asked_at`; `deleteOldReports(db, now)`, which deletes reports 23 hours old or more. A report is made before its stop ends, so with an hourly run it is gone within a day of the end, whatever ended it.
- `not-here-routes.ts`, `not-here-page.ts`: no account, no script, `privatePages()` for the limit, `no-store` and small bodies. Any other stop, or one that isn't `open` or `unconfirmed`: 404 with a link to `/`.

| Route                      | Reply                                                                   |
| -------------------------- | ----------------------------------------------------------------------- |
| `GET /stops/:id/not-here`  | asks "Is <truck> not at <place>?" with one button. Counts nothing       |
| `POST /stops/:id/not-here` | 200, a thank-you with a link to `/`, the same whether or not it counted |

- The visitor's cookie is `__Host-visitor`: a random token, `HttpOnly`, `Secure`, `SameSite=Lax`, one day (a stop lasts 16 hours at most). It is set by the POST only, when missing. The database holds `hashToken()` of it, and `networkHash()` of the address.
- `public-page.ts`: a link "Truck not here?" on an `open` or `unconfirmed` card; the tag "Not confirmed". `map-data.ts`: the label "Not confirmed". `publicStops()` never returns `askedAt`.
- `check-in.ts`: the action `still-here`, offered first while `askedAt` is set; it, "Back soon" and "We've left" call `clearReports()`. An `unconfirmed` stop has the buttons of an open one, and counts as open at another stop. "Add 30 minutes" is no answer.
- `schedule-page.ts`: `<div id="asked">` above the list, always there. For each stop with `askedAt`: "Customers say you're not at <place>. Are you still there?", what customers see or will see, and the "Yes, we're still here" button. The button is there only, not in the stop's own row.
- `public/map.js`: an open schedule page refreshes `#asked` each minute, or an owner would never see the question in time. `refresh()` takes a `path` (default `/`), and without `setPins` it doesn't read `/api/map`. The schedule gets a `#stale` line.
- `server.ts`: `deleteReportsHourly()` runs `deleteOldReports()` at start and hourly. A failure is logged and doesn't stop the server.
- One slice, though it touches more than 4 source files: a new stop state reaches every view of a stop, and reports without the owner's answer have no use.

Red, by `test-writer`: `not-here.test.ts` (AC-26 to AC-29, through the routes; a planned, `back-soon`, ended or unapproved stop is 404 and stores nothing; another Origin 403; the migration's raw rows hold no address and no cookie), two lines in `stop-state.test.ts` for the 10 minutes, `refresh` with a `path` in `map-fallback.test.ts`, and in `server.e2e.test.ts` that starting the server deletes an old report (AC-29).

### Slice 8: weekly repeats (AC-20, AC-21)

Planned 2027-01-01 by the main session, from the outline. Aim for 400 core lines, tests and docs included; the tests get at most 170. Each date is an ordinary stop row, so check-in, change, cancel and reports work on it unchanged.

- `db.ts`: append a migration. `repeats(id, truck_id REFERENCES trucks (id), place, lat, lon, starts TEXT, ends TEXT, last_date TEXT)`: the first date's times as `datetime-local` values in Denver, and the last date once stopped. `stops` gains `repeat_id REFERENCES repeats (id)` and `repeat_date TEXT` (the date's own `YYYY-MM-DD`, which stays when the owner moves that stop), with a unique index on both. `addStop()` takes an optional `repeat: { id, date }`.
- `denver-time.ts`: `weeksLater(local, weeks)`: the same local time, whole weeks later (`Temporal.PlainDateTime`). So 17:00 stays 17:00 across a clock change.
- `repeat.ts` (domain):
  - `saveRepeat(db, truckId, typed, now): string[]`: the rules of a single stop (export `check()` from `schedule.ts` as `checkStop()`), then the other 3 dates must not overlap a stop either: "Start: on Wed, May 26 this overlaps your stop at Mill." Anything wrong: 400 and nothing saved. All in one `transaction()`.
  - `topUp(db, now, truckId?): Skipped[]`: for each repeat (of one truck, or all), the next 4 dates are the first 4 whose end is ahead and that aren't after `last_date`. A date with no row gets one, unless it overlaps (a left stop counts here, because it can be put back): then it is skipped, returned as `{ startsAt, place, other }`, and tried again next time. A cancelled date has its row, so it never comes back, and no fifth date replaces it. Opens a transaction only when a date is missing.
  - `stopRepeat(db, truckId, id, now): boolean`: `id` is a stop from `truckStops()`, else `false`. Sets `last_date` to that stop's `repeat_date` and cancels the repeat's rows with a later `repeat_date` that aren't checked in. That stop stays. On a stop that isn't repeating: changes nothing, `true`.
- `hourly.ts`: `hourly(what, run)`: now and each hour, a failure is logged and tried again; moved out of `not-here.ts`. `deleteReportsHourly()` keeps its signature. `server.ts` also runs `topUp()` hourly.
- `schedule.ts`: `OwnStop` gains `repeats: boolean`: the stop belongs to a repeat that goes on after it.
- `schedule-routes.ts`: every view of `/schedule` calls `topUp()` for the truck first and shows what it skipped. `POST /schedule` with `repeat=weekly` calls `saveRepeat()`. `POST /schedule/:id/stop-repeat`: 303 to `/schedule`, or 404 like the other `:id` routes.
- `schedule-page.ts`: a checkbox "Repeat every week" (`name="repeat"`, `value="weekly"`) on the new-stop form only, which stays ticked after a 400. On a stop with `repeats`: "Repeats every week", and a "Stop repeating" that asks first, like "Cancel": "This date stays. Every later date goes." On the change form of a stop from a repeat: "This changes only this date." A skipped date, above the list: "Wed, Jun 9: your weekly stop at Library Lot wasn't added, because it overlaps your stop at Mill."
- `sample.ts`: delete the sample trucks' repeats too, or the foreign key stops the command.
- **Choosing the point without a tap** (slice 5's follow-up, planned for this slice because it is the same form): `startPicker()` takes an optional `typeButton`. When the map loads, the fields hide as now and the button "Type the latitude and longitude" shows. Clicking it shows the fields, hides the button and moves the focus to `lat`; a `change` in the fields moves the pin.

Red, by `test-writer`, in `repeat.test.ts` with the helpers of `test/helpers/owner.ts`:

- AC-20: a stop posted with `repeat=weekly` for Wed 2027-10-27 17:00 to 20:00 lists 4 dates, across 7 November: the rows' times are 17:00 and 20:00 in Denver (`-06:00`, then `-07:00`), and the same in spring (14 March). A week later the schedule shows the next date, and never a date twice. Without the box, one stop. The checkbox is there, and stays ticked after a 400.
- AC-20: an overlap on a later date of the first 4 gives 400, names the date and the other stop, and saves nothing; a bad field gives the same message as for a single stop. A date that overlaps later on is skipped, the schedule says so, and it is added once the other stop is cancelled.
- AC-20: `topUp()` without a truck adds dates for every truck, which shows in `GET /api/stops`.
- AC-21: cancelling the 2nd date removes only it, and it doesn't come back on later reads. Stopping the repeat on the 2nd date keeps the first two and removes the rest, for customers too, also after weeks; another truck's repeat is untouched. A moved date stays moved after a read. Another truck's stop, or an unknown one, gives 404 on `/stop-repeat`; signed out 401.
- AC-17, in `schedule.test.ts`: the picker's `typeButton` (shown once the map loads; a click shows the fields; a typed point moves the pin).

Docs: `packages/web/AGENTS.md`; the spec's Decisions.

### Answers to the plan's questions

No data, guide or survey behind these; they are judgment.

1. Email goes out by SMTP through a library, so any provider works.
2. The visitor's network address is the socket's, or a header named in a setting. Never trust a forwarded header by default.
3. "Add 30 minutes" is refused with 400 when it would overlap the next stop or pass 16 hours.
4. A `back-soon` stop can't be reported, and tapping "Back soon" clears its reports.
5. A repeat is refused if any of its first 4 dates overlaps. Later, an overlapping date is skipped and the owner is told.
6. AC-11's 20 links per network address are per hour.
7. A refused truck can't apply again: 400.

### Risks

- `node:sqlite` is a release candidate. Its setup stays in `db.ts`.
- Slice 1 adds a `package.json`, a sensitive path: `/security-review` runs before the push.
- The sign-in cookie is `Secure`, so trying slices 3 to 8 on a phone needs HTTPS.

## Slices

| #   | State     | Branch                       | PR  |
| --- | --------- | ---------------------------- | --- |
| 1   | merged    | claude/project-thread-66utcv | 19  |
| 9   | merged    | claude/project-thread-66utcv | 21  |
| 10  | merged    | claude/project-thread-dmia0u | 24  |
| 2   | merged    | claude/project-thread-dmia0u | 35  |
| 3   | merged    | claude/project-thread-72aid5 | 36  |
| 4   | merged    | claude/project-thread-gcgbqp | 37  |
| 5   | merged    | claude/project-thread-izub8y | 38  |
| 11  | merged    | claude/project-thread-izub8y | 39  |
| 6   | merged    | claude/project-thread-fsfivz | 40  |
| 7   | merged    | claude/project-thread-16b7qo | 41  |
| 8   | in review | claude/project-thread-3kjggr |     |

## Next session

Every slice is built. Start line: `Close docs/specs/live-map.md`, in a new session from latest main, once a human has run AC-8.

Now: branch claude/project-thread-3kjggr, uncommitted none, last `pnpm check` passed, next action merge slice 8, then close the spec: mark slice 8 merged, record AC-8 in the spec, set it to `implemented`, move the lessons and follow-ups below and delete this file; follow-ups: ended stops read on every request (weekly repeats add rows each week), a repeat with all 4 dates cancelled has no "Stop repeating", tell the approver about new trucks, spread pins at one place, tests for the start-up refusals and `smtpMailer()`, one copy of the cookie flags, mail over TLS, the visitor's real address and a set `HASH_KEY` in the `deploy` spec, AC-8 after merge.

Read: this plan, the spec, `packages/web/AGENTS.md`.

Follow-up from slice 2:

- Trucks at the same place share one spot, so their pins cover each other, open ones on top. The list shows them all.

Follow-ups from slice 3:

- No automated test covers the start-up refusals in `server.ts` or `smtpMailer()` in `mailer.ts`. A small PR of its own, or the `deploy` spec, can add them.
- The `deploy` spec must use `smtps://` or require TLS for mail: with `smtp://`, mail is encrypted only if the mail server offers it. It must also supply the visitor's real network address, or everyone behind the tunnel shares 20 sign-in links an hour.

Follow-up from slice 4:

- The approver gets no message when a truck signs up. They have to look at `/approvals`. The `alerts` spec can add an email.

Follow-ups from slice 5:

- No automated test runs the map in a real browser. Slice 5 was tried by hand in Chromium, at phone size, with the real map file.

Follow-ups from slice 6:

- `truckStops()` and `publicStops()` read every past stop, and open pages now ask each minute. Leave ended ones out in the SQL.
- Each open page makes 2 of the 300 requests a minute its network address has. The `deploy` spec must supply the real address, or about 150 open pages use them all.
- No automated test covers the timer and the "Copy" button. Both were tried by hand in Chromium, at phone size.

Follow-ups from slice 7:

- "Not here" reports count once per network address. Until the `deploy` spec supplies the visitor's real address, no stop behind the tunnel gets 2 reports. It must also set `HASH_KEY`, or a restart lets one visitor count twice.
- Customers who share an address, such as on one Wi-Fi or behind one mobile carrier's gateway, count as one visitor.
- `not-here-routes.ts` repeats the cookie flags of `auth/routes.ts`. One exported copy would keep them alike.
- No automated test covers the schedule page's timer, as in slice 6. It was tried by hand in Chromium, at phone size.

Follow-ups from slice 8:

- A repeat goes on until the owner stops it, also for a truck that no longer comes. Nobody is told.
- If the owner cancels all 4 listed dates, no stop is left to offer "Stop repeating" until the next date is added.
- To change every date, an owner has to stop the repeat and post it again.
- No automated test covers the sample command with a repeat, or the "Type the latitude and longitude" button on the real page. Both were tried by hand, the button in Chromium at phone size.
- The hourly run also adds dates for refused trucks, which nobody sees.

Lessons: to sign in while developing, open `http://localhost:3000/sign-in` and take the link from the terminal; to approve trucks, start with `ADMIN_EMAIL` set. New owner pages use `requireAccount()` (`auth/access.ts`), `privatePages()` (`auth/routes.ts`), and `page()` and `form()` (`auth/pages.ts`). A page that lets the owner choose a point uses the picker in `public/map.js`. In a cloud container, install Node 26 first (`nvm install 26`). The project needs Node 26 (`.nvmrc`). Estimates must count tests, package config and docs, not only `src/`: run `pnpm slice:size` early. hono is 5.x: check its API in `node_modules`.
