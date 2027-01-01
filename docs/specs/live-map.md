---
status: approved
phase: product
packages: [web]
evidence-date: 2026-12-31
---

# live-map: trucks check in, and customers see who is really open

## Problem

People can't tell which food trucks are open right now, and truck owners repeat their location on social media by hand. This spec builds the basics of the website: a truck signs up, posts its stops and checks in, and customers see it on a map. Its promise is that an open pin means the truck checked in there.

## Scope

**In:**

- One website and server, in `packages/web`.
- Email sign-in for owners, truck sign-up, and one approval per truck.
- Stops with weekly repeats, check-in, extend, back soon and leave.
- A public map and list, open now and coming later, with "Not here" reports.

**Out:** (each item says where it goes instead)

- Containers, the tunnel, backups, the outage alert → `deploy` spec.
- Following a truck, and the start and end reminders → `alerts` spec. Until then the owner sees prompts only while their page is open.
- Noticing that a truck drove away → the truck phone app, after launch.
- Several staff sign-ins per truck → a later spec. One email per truck for now.

## Behaviour

- **One rule for a stop's state.** A domain module takes a stop and the time and returns `planned`, `open`, `back-soon`, `unconfirmed` or `ended`. Everything else calls it. The state is worked out on each read, so a pin comes down on time even if no background job runs.
- **Customers** need no account. The page has "Open now" and "Coming later", as a list and on a map. A truck's details show its food, place, times, a directions link and "Truck not here?".
- **Owners** sign in with an email link. They enter the truck's name, food and one website or social link. Until approved, they can plan stops but the public can't see them.
- **The approver** is the account whose email matches the `ADMIN_EMAIL` setting. They see waiting trucks, with their link, and approve or refuse each.
- **Times** are America/Denver for everyone.
- **Launch area:** latitude 40.15 to 40.36, longitude -111.80 to -111.58.
- **Errors:** bad input gives 400 with a message for the field; not signed in 401; not allowed 403; another truck's stop 404; too many tries 429.
- **Privacy:** public responses never hold an email address. Raw IP addresses are never stored.

## Acceptance criteria

- **AC-1:** Given a stop from 11:30 to 14:00 with no check-in, when the state is read at 11:29 and at 12:00, then it is `planned` both times, and at 14:00 it is `ended`. — `packages/web/test/stop-state.test.ts`
- **AC-2:** Given the same stop checked in at 11:25, when the state is read, then it is `open` from 11:25 to 13:59 and `ended` at 14:00. — `packages/web/test/stop-state.test.ts`
- **AC-3:** Given an approved truck with one open, one planned and one ended stop, and an unapproved truck with a planned stop, when `GET /api/stops` runs, then it returns only the first two, with their states and no email address. — `packages/web/test/public-stops.test.ts`
- **AC-4:** Given the sample data command has run, when the server is started, stopped and started again, then `GET /` returns 200 with "Open now" and "Coming later", and `GET /api/stops` returns the same stops after the restart. — `packages/web/test/server.e2e.test.ts`
- **AC-5:** Given stops in every state, when the map data is built, then each visible stop is one point with its truck, label and state, and `ended` stops are missing. — `packages/web/test/map-data.test.ts`
- **AC-6:** Given the page is served, when its security headers are read, then scripts, map data, fonts and images are allowed only from the site itself. — `packages/web/test/public-page.test.ts`
- **AC-7:** Given the map file is missing or the map fails to start, when the page loads, then the list still shows every stop and a line says the map is unavailable. — `packages/web/test/map-fallback.test.ts`
- **AC-8 (live procedure):** Given a map file cut for the launch area, when a human runs `pnpm --filter @ai-bootstrap/web dev` and opens the page on a phone, then streets show, sample pins sit at the right places, "© OpenStreetMap" is visible, and "Directions" opens a maps app at the pin. — results recorded below after merge.
- **AC-9:** Given an email address, when a sign-in link is asked for, then the reply is the same whether or not the address has an account, and one email is sent. — `packages/web/test/sign-in.test.ts`
- **AC-10:** Given a sign-in link, when it is confirmed within 15 minutes, then the owner is signed in; a second use, or a use after 15 minutes, gives 400; and opening the link without confirming doesn't use it up. — `packages/web/test/sign-in.test.ts`
- **AC-11:** Given 5 links asked for one address within an hour, or 20 from one network address, when another is asked for, then the reply is 429 and no email is sent. — `packages/web/test/sign-in.test.ts`
- **AC-12:** Given a signed-in owner, when the session is inspected, then the cookie is `HttpOnly`, `Secure` and `SameSite=Lax` and lasts 30 days, only hashes of link and session tokens are stored, and signing out ends the session. — `packages/web/test/session.test.ts`
- **AC-13:** Given a request that changes something, when its `Origin` is another site, then the reply is 403 and nothing changes; from the site itself it succeeds. — `packages/web/test/session.test.ts`
- **AC-14:** Given a signed-in owner without a truck, when they send a name, food and an `https://` link, then the truck is waiting for approval; an empty name, a name over 60 characters or a link that isn't `http(s)` gives 400 and names the field. — `packages/web/test/truck-signup.test.ts`
- **AC-15:** Given a waiting truck with a planned stop, when the approver approves it, then the stop appears in `GET /api/stops`; when they refuse it, then it never does. — `packages/web/test/approval.test.ts`
- **AC-16:** Given an owner who isn't the approver, when they open the approval list or approve a truck, then the reply is 403. — `packages/web/test/approval.test.ts`
- **AC-17:** Given a signed-in owner, when they post a stop with a place name, a point in the launch area, a start and an end, then it shows in their schedule as planned. — `packages/web/test/schedule.test.ts`
- **AC-18:** Given a stop that ends before it starts, ends in the past, lasts over 16 hours, overlaps the truck's other stop or lies outside the launch area, when it is posted, then the reply is 400 with the reason and nothing is saved. — `packages/web/test/schedule.test.ts`
- **AC-19:** Given two trucks, when one owner cancels or changes the other's stop, then the reply is 404 and the stop is unchanged; cancelling their own removes it. — `packages/web/test/schedule.test.ts`
- **AC-20:** Given a stop repeating every Wednesday at 17:00, when the schedule is read, then the next 4 dates show, each at 17:00 Denver time, across a daylight saving change too. — `packages/web/test/repeat.test.ts`
- **AC-21:** Given a repeating stop, when the owner cancels one date, then only that date goes; when they stop the repeat, then every later date goes. — `packages/web/test/repeat.test.ts`
- **AC-22:** Given an approved truck's planned stop today, when the owner taps "We're here", then `GET /api/stops` shows it as `open`, also before its start time; with another stop already open the reply is 400. — `packages/web/test/check-in.test.ts`
- **AC-23:** Given an open stop, when the owner adds 30 minutes, then its end moves by 30 minutes; when they tap "We've left", then it is gone from `GET /api/stops`, and until its end time they can put it back. — `packages/web/test/check-in.test.ts`
- **AC-24:** Given an open stop, when the owner taps "Back soon", then customers see `back-soon` with a time 20 minutes ahead; it stays `back-soon` past that time until the owner taps "We're back" or the stop ends. — `packages/web/test/check-in.test.ts`
- **AC-25:** Given an open stop, when the owner's page is built, then it shows a post to copy with the place and end time. — `packages/web/test/owner-page.test.ts`
- **AC-26:** Given an open stop, when 2 different visitors report "Not here", then the owner's page asks if they are still there, and the pin still says `open`. — `packages/web/test/not-here.test.ts`
- **AC-27:** Given that question, when 10 minutes pass with no answer, then the state is `unconfirmed` and the stop is still listed; when the owner answers "still here", then it is `open` and the reports are cleared. — `packages/web/test/not-here.test.ts`
- **AC-28:** Given one visitor, when they report a stop 5 times, or clear their cookie and report again from the same network address, then it counts once. — `packages/web/test/not-here.test.ts`
- **AC-29:** Given a report, when the database is read, then it holds a keyed hash of the network address and not the address, and reports of ended stops are deleted within a day. — `packages/web/test/not-here.test.ts`

## Slices

| #   | ACs                              | What ships                                                                                                         | Est. core lines |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------- |
| 1   | AC-1, AC-2, AC-3                 | Walking skeleton: the stop-state rule, the database and the public stops API.                                      | 390             |
| 9   | AC-4                             | Built second, before slice 2: the public list page, the server and sample data.                                    | 350             |
| 10  | AC-6                             | Built third, before slice 2: security headers that allow only our own files, and a "Directions" link on each stop. | 200             |
| 2   | AC-5, AC-7, AC-8                 | The map with pins, served from our own server.                                                                     | 350             |
| 3   | AC-9, AC-10, AC-11, AC-12, AC-13 | Owner sign-in by email link.                                                                                       | 390             |
| 4   | AC-14, AC-15, AC-16              | Truck sign-up with approval. One slice: a sign-up nobody can approve has no use.                                   | 330             |
| 5   | AC-17, AC-18                     | The owner's schedule: post a stop, with its point picked on a map.                                                 | 390             |
| 11  | AC-19                            | Built right after slice 5: change or cancel a stop.                                                                | 220             |
| 6   | AC-22, AC-23, AC-24, AC-25       | Check-in and the other one-tap buttons. One slice: they share one state rule and one owner screen.                 | 390             |
| 7   | AC-26, AC-27, AC-28, AC-29       | "Not here" reports.                                                                                                | 330             |
| 8   | AC-20, AC-21                     | Weekly repeats.                                                                                                    | 250             |

## Open questions

- **Which web framework?** → default: A.

  | Option                    | Basis    | Evidence                                                                          | Source                                       |
  | ------------------------- | -------- | --------------------------------------------------------------------------------- | -------------------------------------------- |
  | **A. Hono (recommended)** | practice | Runs on Node through an official adapter that also serves static files.           | https://hono.dev/docs/getting-started/nodejs |
  | B. Node's `http` alone    | judgment | No dependency, but we would write routing, cookies and header handling ourselves. |                                              |

- **Which database?** → default: A.

  | Option                                       | Basis    | Evidence                                                                                                                                | Source                                                                    |
  | -------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
  | **A. SQLite, built into Node (recommended)** | practice | SQLite says sites under 100,000 hits a day should work fine. Node 26 marks its module a release candidate, so its API may still change. | https://www.sqlite.org/whentouse.html, https://nodejs.org/api/sqlite.html |
  | B. PostgreSQL                                | judgment | Better for many writes at once or several servers. A second service to run and back up.                                                 |                                                                           |

- **How do owners sign in?** → default: A.

  | Option                          | Basis    | Evidence                                                                                 | Source |
  | ------------------------------- | -------- | ---------------------------------------------------------------------------------------- | ------ |
  | **A. Email link (recommended)** | judgment | No password to forget or leak. Needs an email sender, which the brief already allows.    |        |
  | B. Email and password           | judgment | Works when email is slow, but we would store passwords, and still need email for resets. |        |

- **Where does the street map come from?** → default: A.

  | Option                                      | Basis    | Evidence                                                                                                    | Source                                        |
  | ------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
  | **A. Our own Protomaps file (recommended)** | practice | One file cut to the launch area from OpenStreetMap data, copied to our own storage and shown with MapLibre. | https://docs.protomaps.com/basemaps/downloads |
  | B. A hosted map service                     | judgment | Less to set up, but visitors' map requests go to another company, and it can start to cost money.           |                                               |

- **Can the server run containers, always on?** → default: A. Only the `deploy` spec depends on it.

  | Option                   | Basis    | Evidence                                       | Source |
  | ------------------------ | -------- | ---------------------------------------------- | ------ |
  | **A. Yes (recommended)** | judgment | The brief's assumption for a home server.      |        |
  | B. No                    | judgment | `deploy` would run Node directly as a service. |        |

- **Is it free at launch?** → default: A.

  | Option                   | Basis    | Evidence                                   | Source |
  | ------------------------ | -------- | ------------------------------------------ | ------ |
  | **A. Yes (recommended)** | judgment | Getting trucks to join is the hard part.   |        |
  | B. Trucks pay            | judgment | Adds payments, which the brief leaves out. |        |

- **Do customers need an account for the map?** → default: A.

  | Option                                  | Basis    | Evidence                                                    | Source |
  | --------------------------------------- | -------- | ----------------------------------------------------------- | ------ |
  | **A. No, only to follow (recommended)** | judgment | Anyone can open the map from a shared link.                 |        |
  | B. Yes                                  | judgment | Makes false reports harder, but turns away casual visitors. |        |

- **What is it called for now?** → default: A.

  | Option                                | Basis    | Evidence                                                 | Source |
  | ------------------------------------- | -------- | -------------------------------------------------------- | ------ |
  | **A. "Food Truck Map" (recommended)** | judgment | Plain, and kept in one setting, so it is easy to change. |        |
  | B. Pick a name first                  | judgment | Holds up the build for something easy to change.         |        |

- **Is there a deadline?** → default: A.

  | Option                                        | Basis    | Evidence                                                     | Source |
  | --------------------------------------------- | -------- | ------------------------------------------------------------ | ------ |
  | **A. No, but aim for May 2027 (recommended)** | judgment | Orem's weekly food truck night ran May to October in 2026.   |        |
  | B. A fixed date                               | judgment | Later slices, such as weekly repeats, could wait to meet it. |        |

## Decisions

Product-owner decisions, dated.

- 2026-12-31 (from the agreed brief): website first; own server; only owners add trucks; check-in is required; the product owner approves each truck once; launch in Provo and Orem.
- 2026-12-31 (from the agreed brief): reports never create or remove a pin. After 2 reports and 10 minutes with no answer it says "Not confirmed".
- 2026-12-31: spec approved, with slices 1 to 8 in order and the default answer to every open question.
- 2026-12-31: agents queue each slice's PR themselves once its checks are green.

Building agents' decisions, not the owner's:

- 2027-01-01: slice 1 measured 683 lines, over the cap of 600, so AC-4 moved to a new slice 9, built second. No criterion changed.
- 2027-01-01: the page and `GET /api/stops` together allow 300 requests a minute per network address, then replies 429. The number is a guess; the address is kept only in memory.
- 2027-01-01: slice 2 measured 625 lines, over the cap of 600, so AC-6 moved to a new slice 10, built before it. No criterion changed.
- 2027-01-01: the pins' data, `GET /api/map`, shares the page's 300 requests a minute. The map's files have their own count of 3,000, because one visitor panning the map makes many requests. Both numbers are guesses.
- 2027-01-01: map labels use the visitor's own fonts, so the site hosts no font files. Shop and road-number icons are left off the map.
- 2027-01-01: "Directions" opens a Google Maps link, which works on iPhone and Android, with or without the app.
- 2027-01-01: a planned stop past its start time says "Not here yet" on the page, as in the design mockup.
- 2027-01-01: mail goes out by SMTP through `nodemailer`. If it fails, the reply is 503. Without mail settings the link is printed to the terminal, and the server refuses to start that way on an `https` address.
- 2027-01-01: a refused ask for a sign-in link doesn't count towards the limits. One whose email failed does.
- 2027-01-01: a truck's food is required, up to 100 characters. Its name and food need a letter or a number. Its link has at most 300 characters and no user name or password, which can make it look like another site. The lengths are guesses.
- 2027-01-01: approving or refusing a truck is final on the site, and a refused account can't sign up another truck. Only a change in the database undoes it.
- 2027-01-01: slice 5 measured 670 lines, over the cap of 600, so AC-19 moved to a new slice 11, built right after it. No criterion changed.
- 2027-01-01: a stop's place has at most 100 characters, with a letter or a number, and a stop ends within a year, which catches a mistyped year. Both numbers are guesses. Stops over 6 days ahead show their date, for customers too, because "Wed" alone would mean the next one.
- 2027-01-01: a cancelled stop stays in the database, marked, and can't be brought back on the site. An open stop can be cancelled, which takes its pin down, but not changed: an open pin means the truck checked in at that place.
- 2027-01-01: "We're here" works only on the stop's day in Denver, or once the stop has started. A button that no longer fits, from a second tap or an old page, changes nothing.
- 2027-01-01: "Add 30 minutes" counts once for each end time the page showed, so a double tap adds 30 minutes. It stops at 16 hours and at the next stop.
- 2027-01-01: a left stop can be put back until its end, unless another stop is open or now overlaps it. It blocks no new stop.
- 2027-01-01: "Cancel" asks first, because it can't be undone.
- 2027-01-01: an open public page reloads its list and pins each minute while visible. If it can't, it says it may be out of date.
- 2027-01-01: only an `open` or `unconfirmed` stop can be reported. "Truck not here?" opens a page that asks first, and the thank-you is the same whether or not the report counted.
- 2027-01-01: visitors on one network address, such as a shared Wi-Fi, count as one.
- 2027-01-01: "Back soon" and "We've left" also answer the question and clear the reports. "Add 30 minutes" doesn't.
- 2027-01-01: the owner's open schedule page checks for the question each minute, or they would miss the 10 minutes.
- 2027-01-01: the visitor's cookie lasts one day. Reports are deleted 23 hours after they are made, by an hourly run, so always within a day of the stop's end.
- 2027-01-01: each weekly date is a stop of its own: changing or cancelling one leaves the others alone. "Stop repeating" keeps the date it was tapped on and removes the later ones.
- 2027-01-01: a weekly stop is refused if any of its first 4 dates overlaps another stop. Later, an overlapping date is skipped and the owner is told.
- 2027-01-01: a cancelled date isn't replaced by a fifth one. A repeat runs until the owner stops it.

## Dependencies

- Brief: [docs/briefs/live-map.md](../briefs/live-map.md).
- The first slice becomes the project's golden slice (`AGENTS.md`).

## Live procedure results

None yet.
