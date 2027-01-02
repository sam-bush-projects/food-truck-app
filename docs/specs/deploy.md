---
status: approved
phase: product
packages: [web, harness]
evidence-date: 2027-01-01
---

# deploy: the site is online, backed up and watched

## Problem

Only someone running the code can see the site. Truck owners and customers need a public address. Once they use it, a lost disk, a silent outage or a bad release would break the promise that a pin is real.

## Scope

**In:**

- A container image, and the Kubernetes files that run it on the product owner's own cluster, behind their existing Cloudflare Tunnel.
- What the site needs behind a tunnel: the visitor's real address, a health check, and a refusal to start with unsafe settings.
- Hourly backups outside the home, a tested restore, and an email when a backup or the site stops.
- A short privacy page, since the site keeps owners' email addresses, and a button that deletes an owner's account.
- Releases after a merge, each with one click from the product owner.

**Out:** (each item says where it goes instead)

- Following trucks, and reminders → `alerts` spec.
- A name, and a domain of its own → a later change to settings, DNS and the mail sender. No code.
- Staying up when the home's only server, power or internet fails → not planned. The site is offline until it is back.
- More than one running copy → not planned. SQLite allows one server.
- Automatic rollback → not planned. The runbook has the command.

## Behaviour

- **Route:** visitor → Cloudflare (HTTPS) → the existing tunnel → the cluster's ingress → the site. No router port opens, and DNS shows Cloudflare's addresses.
- **Nothing private in this public repository.** It holds no home address, internal IP or host name, key or personal email. Those are in Kubernetes Secrets, GitHub's `production` environment, or the product owner's own notes.
- **Image:** `ghcr.io/sam-bush-projects/food-truck-app`, tagged with the commit. It holds the map file, which is kept in this repository. It runs as a user that isn't root.
- **One copy.** SQLite on one volume, so the old copy stops before the new one starts. Each release takes the site offline for some seconds. The server stops within 5 seconds of being told to.
- **Visitor address:** a new setting, `CLIENT_IP_HEADER`, names the header to read. On the cluster it is `CF-Connecting-IP`. Unset, the socket's address counts, as today. Set but missing or invalid in a request, all such visitors share one count. Only the ingress may connect to the site, so the internet can't forge it. A device on the home network could.
- **Health:** `GET /healthz` returns 200 when the database answers, and 503 when it doesn't. It isn't counted in the request limits.
- **Safe start:** with an `https` `PUBLIC_URL`, the server refuses to start without `HASH_KEY`, or with an `SMTP_URL` that isn't `smtps:`. The message names the setting, never its value.
- **HTTPS only:** with an `https` `PUBLIC_URL`, replies carry `Strict-Transport-Security` for this host alone.
- **Mail:** sent through Resend by SMTP over TLS. If its free limit is used up, the page says the email couldn't be sent, as it does today.
- **Backups:** each hour a job copies the database, removes sessions, sign-in links and "Not here" reports from the copy, and uploads it to a private bucket. So a restore signs everyone out, and reports are still gone within a day. Files are deleted after 28 days and locked for their first 14. At 2 GB in the bucket the job stops and fails, to stay inside the free amount.
- **Alerts:** a missing backup and an unreachable site each email the product owner.
- **Privacy page:** `/privacy`, linked from every page. It says what is kept, for how long and where: an owner's email and truck, hashed addresses, the cookies, Cloudflare and Resend.
- **Deleting an account:** a signed-in owner opens "Delete my account", reads what goes, and confirms once. The account, its truck, stops, weekly repeats, their reports and every session go at once, and its unused sign-in links stop working. An account is otherwise kept. Backups hold a deleted account for up to 29 days more. A used sign-in link's record, with the email, goes within 2 hours. Signing in again starts an empty account, whose truck needs approval again. No id is ever used twice, so an old page can't act on someone else's new truck or stop.
- **Releases:** a merge that changes the site builds an image. A job then waits for the product owner's click and puts exactly that commit online. Its access to the cluster covers this site's named objects only. Agents never approve a release.

## Acceptance criteria

- **AC-1:** Given the built image, when it is started with an empty data folder, then it runs as a user that isn't root, `GET /healthz` and `GET /` return 200, and a range request for `/map/tiles.pmtiles` returns 206. — `packages/web/test/image.e2e.test.ts`
- **AC-2:** Given a closed database, when `GET /healthz` runs, then it returns 503; with an open one it returns 200, also for the 301st request in a minute. — `packages/web/test/health.test.ts`
- **AC-3:** Given a running server, when it gets `SIGTERM`, then it exits with code 0 within 5 seconds, and a stop saved before it is there after a restart. — `packages/web/test/server.e2e.test.ts`
- **AC-4:** Given `CLIENT_IP_HEADER` is set, when two visitors with different addresses in it come through one socket, then each has its own count for page requests, sign-in links and "Not here" reports; requests with the header missing or invalid share one count. Unset, the header is ignored. — `packages/web/test/client-address.test.ts`
- **AC-5:** Given an `https` `PUBLIC_URL`, when a page is served, then it has `Strict-Transport-Security` without `includeSubDomains`; with `http` it has none. — `packages/web/test/public-page.test.ts`
- **AC-6:** Given an `https` `PUBLIC_URL`, when the server starts without `HASH_KEY`, or with an `smtp:` `SMTP_URL`, then it exits with a code other than 0 and names the setting but not its value. — `packages/web/test/server.e2e.test.ts`
- **AC-7:** Given the files in `deploy/k8s/`, when they are parsed, then the site has 1 replica, strategy `Recreate`, a volume claim for its data, probes on `/healthz`, memory limits, no root user, and `SMTP_URL`, `HASH_KEY` and `ADMIN_EMAIL` only from a Secret. — `packages/harness/test/deploy.test.ts`
- **AC-8:** Given its network policies, when they are parsed, then only the ingress may connect to the site, and the site may connect only to cluster DNS and to public addresses on the mail port. — `packages/harness/test/deploy.test.ts`
- **AC-9:** Given every file under `deploy/`, when it is searched, then it holds no private IP address other than the blocked ranges of the network policies, and no Secret with a value. — `packages/harness/test/deploy.test.ts`
- **AC-10 (live procedure):** Given the setup steps in `deploy/k8s/README.md` are done, when the product owner runs `kubectl apply -k deploy/k8s` and opens the public address on a phone that isn't on the home Wi-Fi, then the map shows streets, a sign-in email arrives and signs them in, and a test truck can be approved, post a stop and check in. After `kubectl -n food-truck-map rollout restart deploy/food-truck-map` the stop is still there. — results recorded below after merge.
- **AC-11 (live procedure):** Given the uptime check is on, when the product owner runs `kubectl -n food-truck-map scale deploy/food-truck-map --replicas=0`, then an email says the site is down within 15 minutes; after `--replicas=1` another says it is back. — results recorded below after merge.
- **AC-12:** Given a database with accounts, trucks, stops, sessions, sign-in links and reports, when the backup copy is made while the server writes, then the copy passes `PRAGMA integrity_check`, has every account, truck and stop, and has no session, sign-in link or report, nor their bytes in the file. — `packages/web/test/backup.test.ts`
- **AC-13:** Given stand-ins for the upload and the ping, when the backup job runs, then a good copy is uploaded once under a name with its UTC time and pinged once; when the copy or the upload fails, the stored size differs, or the bucket would pass 2,000,000,000 bytes, then the job exits with a code other than 0 and doesn't ping. — `packages/harness/test/backup-job.test.ts`
- **AC-14:** Given the site, when `GET /privacy` runs, then it returns 200 and names what is kept, for how long, Cloudflare and Resend, and every public and owner page links to it. — `packages/web/test/privacy.test.ts`
- **AC-15 (live procedure):** Given one backup in the bucket, when the product owner follows "Restore drill" in `deploy/k8s/README.md` with that file, then the numbers of accounts, trucks and stops match the live site; and with the check's period shortened, a missing backup sends an email within 10 minutes. — results recorded below after merge.
- **AC-16:** Given the release workflow, when it is parsed, then a pull request builds and tests the image but publishes nothing; a push to `main` that touches no site, `deploy/` or lock file starts nothing; the release job uses environment `production`, needs the image job, runs one at a time, and every third-party action is pinned to a commit. — `packages/harness/test/release.test.ts`
- **AC-17:** Given the cluster role for the release job, when it is parsed, then it is limited to one namespace, names each object, has no wildcard, and can't read Secrets, run commands in the site or delete its volume. — `packages/harness/test/release.test.ts`
- **AC-18:** Given stand-ins for `kubectl` and `curl`, when `deploy.sh` runs, then it applies exactly the checked-out commit, waits for it, and asks the public `/healthz`; if a newer commit is already online, the new copy isn't ready in 180 seconds or `/healthz` isn't 200 within 60, it exits with code 1, names the step and prints the rollback command. — `packages/harness/test/release.test.ts`
- **AC-19 (live procedure):** Given the release access is set up, when a pull request that changes the site merges, then nothing changes online until the product owner approves the run; after it, the run is green and `kubectl -n food-truck-map get deploy -o wide` shows that commit. — results recorded below after merge.
- **AC-20:** Given two owners with trucks, stops, weekly repeats, reports and sessions, when one opens `/account/delete`, then nothing changes yet; when they confirm, every row of theirs is gone, each of their sessions and unused links has stopped working, and the other owner's rows are untouched. Signed out, or from another origin, nothing is deleted. An approval sent for a truck deleted since gives 404, and a truck signed up after it still waits. `/sign-in` links to it, and `/privacy` names it. — `packages/web/test/account-deletion.test.ts`

## Slices

| #   | ACs                            | What ships                                                                                                                        | Est. core lines |
| --- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 1   | AC-1, AC-2, AC-3               | Walking skeleton: one image that holds the whole site and the map, starts, reports its health and stops cleanly.                  | 330             |
| 2   | AC-4, AC-5, AC-6               | The site is safe behind the tunnel: real visitor addresses, and no start with unsafe settings.                                    | 300             |
| 3   | AC-7, AC-8, AC-9, AC-10, AC-11 | The site is online at its public address, started by hand, with an outage email. One slice: the live check needs all of it.       | 390             |
| 4   | AC-12, AC-13, AC-14, AC-15     | Hourly backups with a tested restore, and the privacy page that says where they are. No truck owner is invited before this ships. | 390             |
| 5   | AC-16, AC-17, AC-18, AC-19     | A merged change goes online after one click.                                                                                      | 390             |
| 6   | AC-20                          | An owner deletes their own account. Built before slice 5, and before any truck owner is invited.                                  | 200             |

Slice 3 needs the first image, so slice 1 also publishes one from `main`; slice 5 adds the release job to that workflow.

## Human setup

Exact commands come with each slice, and each step gets a row in `docs/setup.md`.

- **Before slice 3 goes live:** make the image public on GitHub; create a Resend key that can only send, and the Kubernetes Secret; add the public address to the tunnel; create the uptime check.
- **Before slice 4 goes live:** create a private bucket with its two rules and a key for that bucket only; create the backup check.
- **Before slice 5 goes live:** create the `production` environment with the product owner as reviewer, limited to `main`; then the cluster access and the network login for the release job.

## Open questions

- **Which address does it start on?** → default: A.

  | Option                                                             | Basis              | Evidence                                                                                                                                        | Source                                                                             |
  | ------------------------------------------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
  | **A. A subdomain of the product owner's own domain (recommended)** | practice, judgment | One tunnel can publish several addresses, so nothing new to buy. It shows the owner's name. Moving later signs owners out and breaks old links. | https://developers.cloudflare.com/tunnel/concepts/routing/                         |
  | B. Its own domain first                                            | practice, judgment | Nothing to move later, but it needs a name now and a yearly fee. Cloudflare sells domains at the registry's price.                              | https://www.cloudflare.com/application-services/products/registrar/buy-app-domains |

- **Who starts a release?** → default: A.

  | Option                                     | Basis    | Evidence                                                                                                                  | Source |
  | ------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------- | ------ |
  | **A. One click per release (recommended)** | judgment | Agents merge their own pull requests here, so the click is the only point where a person sees a change before it is live. |        |
  | B. Every merge goes online by itself       | judgment | No waiting, but a bad merge reaches truck owners unseen. Removing the reviewer later needs no code.                       |        |

- **How are backups made?** → default: A.

  | Option                                               | Basis              | Evidence                                                                                                                                                         | Source                                        |
  | ---------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
  | **A. An hourly copy to Cloudflare R2 (recommended)** | practice, judgment | At most an hour is lost. Free up to 10 GB a month. Private rows are removed first, and the bucket can lock files against deletion.                               | https://developers.cloudflare.com/r2/pricing/ |
  | B. Litestream, a continuous copy                     | practice, judgment | Loses about a second. But the copy includes sessions and reports, it deletes its own old files, so they can't be locked, and a stopped copy is harder to notice. | https://litestream.io/tips/                   |

- **Who sends the sign-in emails?** → default: A.

  | Option                                                              | Basis              | Evidence                                                                                                                                                             | Source                        |
  | ------------------------------------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
  | **A. Resend, from a sending domain already verified (recommended)** | practice, judgment | Free for 100 emails a day and 3,000 a month, shared with the owner's other projects. No DNS change, and it keeps the last of 3 free domains for the site's own name. | https://resend.com/pricing.md |
  | B. Resend, with a new sending domain                                | practice, judgment | The address matches the site, but it uses the last free domain, and a real name would need it again.                                                                 | https://resend.com/pricing.md |

- **What watches the site?** → default: A.

  | Option                                             | Basis              | Evidence                                                                                                              | Source                                  |
  | -------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
  | **A. UptimeRobot's free plan (recommended)**       | practice, judgment | Looks from outside every 5 minutes and emails. Allows commercial use. Needs a free account.                           | https://uptimerobot.com/pricing/?like=1 |
  | B. A job on the cluster that pings Healthchecks.io | practice, judgment | No new account, since backups use it too (20 free checks), but it is more to build, and it sees the site from inside. | https://healthchecks.io/pricing/        |

## Decisions

Product-owner decisions, dated.

- 2026-12-31 (from the agreed brief): own server behind a tunnel, so its address stays hidden; containers; backups kept elsewhere; an outage alert; under $25 a month.
- 2027-01-01: spec approved, with the slices in order and the default answer to every open question. The address is trucks.samuelbush.me for now.
- 2027-01-01: the street map file is kept in this repository, not in a GitHub release. Each map update adds about 8 MB to the history for good.
- 2027-01-02: owners delete their own account with a button on the site, instead of asking by email. Chosen on a decision card; AC-20 and slice 6 were added for it. A refused owner can so start over, and waits for approval again; `live-map` had said only a change in the database undoes a refusal.

## Dependencies

- Brief: [docs/briefs/live-map.md](../briefs/live-map.md). `live-map`: every slice merged.
- The deployment pattern is the one the product owner's `job-alerts` repository already uses on the same cluster.
- Mail: [Resend's SMTP settings](https://resend.com/docs/send-with-smtp.md). Visitor address: [Cloudflare's headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/).
- Cloudflare's Bot Fight Mode must stay off for the domain: it challenges automated health checks and can't be skipped by rule ([limits](https://developers.cloudflare.com/bots/get-started/bot-fight-mode/)).

## Live procedure results

None yet.
