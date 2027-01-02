---
spec: docs/specs/deploy.md
---

# deploy: handoff

## Plan

Reviewed 2027-01-01 by the main session.

Every test goes inside `describe('deploy')`. Files that already have a `describe('live-map')` get a second `describe`.

### AC → test map

| AC           | Tier                | Test file                                                                                                       |
| ------------ | ------------------- | --------------------------------------------------------------------------------------------------------------- |
| AC-1         | e2e (Docker)        | `packages/web/test/image.e2e.test.ts`                                                                           |
| AC-2         | unit                | `packages/web/test/health.test.ts`                                                                              |
| AC-3, AC-6   | e2e                 | `packages/web/test/server.e2e.test.ts`                                                                          |
| AC-4         | unit                | `packages/web/test/client-address.test.ts`                                                                      |
| AC-5         | unit                | `packages/web/test/public-page.test.ts`                                                                         |
| AC-7 to AC-9 | unit                | `packages/harness/test/deploy.test.ts`; AC-9 also runs on made-up bad text                                      |
| AC-12        | unit, file database | `packages/web/test/backup.test.ts`                                                                              |
| AC-13        | unit, child process | `packages/harness/test/backup-job.test.ts`, one case per failure                                                |
| AC-14        | unit                | `packages/web/test/privacy.test.ts`                                                                             |
| AC-16, AC-17 | unit                | `packages/harness/test/release.test.ts`                                                                         |
| AC-18        | unit, child process | `packages/harness/test/release.test.ts`, one case per failure                                                   |
| others       | live                | AC-10, AC-11 after slice 3; AC-15 after slice 4; AC-19 after slice 5. The owner runs them; recorded in the spec |

### Slice 1

Tests:

1. `health.test.ts`: `createApp()` with `openDatabase(":memory:")` and a fixed clock and address. Open gives 200, after `db.close()` 503. 301 calls in a minute are all 200, and `GET /` from that address is then still 200.
2. `server.e2e.test.ts`: move `start()`, `stop()` and the cleanup to file level; leave the live-map assertions as they are. AC-3: save an approved truck with a future stop, keep a half-sent request open on a raw socket, send `SIGTERM`, expect exit code 0 and no signal in under 5 seconds, start again and find the stop.
3. `image.e2e.test.ts`: uses the image named in `IMAGE`, or builds it. Without Docker it fails, never skips. Async `docker` calls with `cleanEnv()`, a build timeout of about 10 minutes, a fresh volume on `/data`, a free local port. `id -u` isn't 0; `/healthz` and `/` are 200; `Range: bytes=0-6` on the tiles gives 206 and `PMTiles`. `docker stop` leaves exit code 0. Always removes the container and volume.
4. `vitest.e2e.config.ts`: `fileParallelism: false`.

Source:

1. `app.ts`: `GET /healthz` without the limit. A small query on a real table. No error detail, `Cache-Control: no-store`.
2. `server.ts`: on `SIGTERM`, close the server, then the database, then exit 0. After 3 seconds, close open connections.
3. `packages/web/Dockerfile`, two stages from `node:26-slim` pinned by digest. Production dependencies only, `--ignore-scripts`. The map file is copied from `packages/web/map/`. Data in `/data`, owned by 1000. `USER 1000:1000`, `CMD` in exec form, source label.
4. `packages/web/Dockerfile.dockerignore`: ignore everything, then allow what the image needs.
5. `.github/workflows/release.yml`: on pull requests and on pushes to `main` that touch `packages/web/**`, `deploy/**` or `pnpm-lock.yaml`. Job `image` builds and tests. Job `publish` runs only on `main`, pushes the tested image, and is the only one with `packages: write`. Actions pinned to commits.
6. Docs: `packages/web/AGENTS.md`, `docs/testing.md`, `docs/setup.md`.

### Slice 2

- `src/client-address.ts`: header name and socket lookup in, one `ClientAddress` out. Missing, invalid and comma-separated values share one count and never fall back to the socket.
- `src/settings.ts`: the checks now in `server.ts`, plus `HASH_KEY`, `smtps:` and a valid header name. Include one valid `https` set-up that starts. An empty setting counts as unset.
- `src/security-headers.ts` becomes a function of `publicUrl`. With `https`: `max-age=31536000`, and neither `includeSubDomains` nor `preload`. Remove the gotchas this fixes from `packages/web/AGENTS.md`.

### Slice 3

- `deploy/k8s/`: every object is named `food-truck-map`, in the namespace of that name, with the label `app.kubernetes.io/component: site` (slice 4's job gets another component). No Secret file: `README.md` gives the command.
- The image tag is slice 2's commit, or a later published one: slice 1's image ignores `CLIENT_IP_HEADER`.
- `deploy/k8s/README.md`: setup, AC-10, AC-11, rollback, and a warning that deleting the whole set deletes the data. Each step says whether it needs a computer. It names no internal address or personal email.
- `packages/harness/src/deploy.ts` holds the checks: documents or text in, a list of problems out. AC-8 adds up all policies that select the site's pods. AC-9 also runs on made-up bad and good text.
- Asked for by slice 2's session: a test that `https` with no `SMTP_URL` stops the start (AC-6), and the `Mail settings` row in `docs/setup.md`.

### Slice 4

- `src/backup.ts`: `VACUUM INTO` a new file, delete the three private tables' rows there, `VACUUM` again, check integrity, leave no `-wal` file. `src/backup-job.ts`: size check, upload, stored-size check, ping. An hourly CronJob on the site's node that never overlaps itself, with its own network policy.
- `src/privacy-page.ts`, linked from `public-page.ts` and `page()` in `auth/pages.ts`. It shows the new setting `CONTACT_EMAIL`. An hourly run deletes old sign-in links and ended sessions, so that its times are true.

### Slice 5

- `deploy/deploy.sh`, the role and binding (kept out of what the release job applies), and a `release` job in `release.yml`, skipped until a repository variable is set.

### Slice 6

Built before slice 5. AC-20: `packages/web/test/account-deletion.test.ts`, unit.

- `src/auth/account.ts`: `deleteAccount(db, accountId, now)`, one transaction, children first (`stops` before `repeats`; reports go by cascade). Unused links of that email are marked used, not deleted: deleting them would reset the sign-in limits. They go within 2 hours as always.
- `GET` and `POST /account/delete` in `auth/routes.ts`, behind `requireAccount`; the page in `auth/pages.ts`, linked from `/sign-in`. The reply clears the cookie.
- Ids (`src/db.ts`, `newId()`): SQLite gives a deleted highest id to the next row, so accounts, trucks, stops and repeats get ids made from the time, in order and never used twice. No migration.
- `/privacy` names the button in place of the email request, and `CONTACT_EMAIL` is for questions.

### Answers

- **Map file:** kept in the repository, at `packages/web/map/map.pmtiles` (7.9 MB). A cloud thread can't create GitHub releases.
- **Image test:** in `pnpm test:e2e` and in `release.yml`.
- **Backup upload:** a Node script that calls a pinned `rclone` in the site image, so one script covers every failure in AC-13.
- **Cluster facts:** the same cluster as the owner's public `job-alerts` repository. Its `deploy/k8s/README.md` shows the ingress controller's labels, that network policies are enforced, how the release job reaches the cluster, and the commands to copy.

### Risks

- `/security-review` is needed for every slice: each touches `packages/web/src/**`, the `Dockerfile`, `deploy/` or a workflow.
- Old sign-in links are deleted only when the next one is asked for, so `/privacy` must not promise an hour unless slice 4 also deletes them hourly.
- Whoever can change the Deployment can read its Secret, so the owner's click is the real control, not the role.
- Applying slice 3's files by hand after slice 5 puts an older image back. The README must say so.

## Slices

| #   | State       | Branch                       | PR  |
| --- | ----------- | ---------------------------- | --- |
| 1   | merged      | claude/project-thread-liyc75 | #50 |
| 2   | merged      | claude/project-thread-9y5pcp | #51 |
| 3   | merged      | claude/project-thread-zm81ip | #53 |
| 4   | merged      | claude/project-thread-4jueu3 | #54 |
| 5   | not started |                              |     |
| 6   | in review   | claude/project-thread-4jueu3 |     |

## Next session

Start line: `Build slice 5 of docs/specs/deploy.md`, in a new session from latest main.

Now: branch claude/project-thread-4jueu3, uncommitted none, last `pnpm check` passed, next action merge slice 6, then raise the image tags in `site.yaml` and `backup.yaml` to its commit, then build slice 5. Open follow-up, before a truck owner is invited: steps in `deploy/k8s/README.md` to restore when the live database is damaged or no pod stays up.

Read: the spec, this file, `packages/web/AGENTS.md`.

Lessons:

- In a cloud thread, start Docker with `dockerd` first. The image build there needs the sandbox's proxy and certificate: build a temporary copy of the `Dockerfile` with both added, then run the image test with `IMAGE=<name>`. Never commit that copy.
- The first image publish from `main` failed with `denied` after every layer was uploaded. One re-run of the job passed with no change.
- Slice 3's default-deny policy and `restricted` pod security cover the whole namespace, so slice 4's job needs its own policy and the same security settings as `site.yaml`.
- CI fix round 1 of slice 2: a test that asks for `/map/style.json` 3,000 times ran out of its 5 seconds in the merge queue. Since slice 1 committed the map, each request built the style again. It is now built once (about 2 s to 0.1 s).
- `pnpm test:e2e` builds the image, so the `check` job in CI does too.
