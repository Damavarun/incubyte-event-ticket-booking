# Event Ticket Booking System

An Incubyte TDD kata that uses Express, TypeScript, SQLite, React, and Tailwind. Customers can find upcoming events, book tickets, and cancel eligible bookings. Admins can create and edit events, add seats, and delete events without booking history.

## Screenshots

These four screenshots show the final midnight-blue build running locally with demo data. Codex captured the event list, a confirmed booking, and admin management in the browser, plus the event list at 390px. The production build and all 32 tests passed.

| Browse and book | My bookings |
| --- | --- |
| ![Event list with booking total](docs/screenshots/desktop-events.jpg) | ![Customer booking](docs/screenshots/desktop-bookings.jpg) |

| Manage events (admin) | Phone layout |
| --- | --- |
| ![Admin event management](docs/screenshots/desktop-admin.jpg) | <img src="docs/screenshots/mobile-events.jpg" alt="Event list on a phone" width="260"> |

## Run locally

Use Node.js 22.13 or later. From the repository root:

```sh
npm ci
npm test
npm run build
npm start
```

Open http://127.0.0.1:3000. The server serves the built frontend and API on the same port. SQLite data is stored in `data/tickets.sqlite`. For client development, keep the API running and use `npm run dev:client` in a second terminal.

### Create a local admin

In PowerShell, use an email address that has not already been registered. Supply a password of 8 to 128 characters to the process, then clear it from the environment.

```powershell
$env:ADMIN_EMAIL = Read-Host 'Admin email'
$secret = Read-Host 'Admin password' -AsSecureString
$env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
try { npm run admin } finally { Remove-Item Env:ADMIN_PASSWORD }
```

Use that account to create a future event. Demo events and bookings live in the local SQLite database. The repository contains test fixtures and starts without seeded demo data. The city field is optional and is saved as part of the venue so it can be searched. The UI displays ticket prices in INR and shows event times in the viewer’s local time zone. Sign out and create a customer account through the signup form to search, book, and cancel. The admin command creates a new account and rejects an existing email.

## API

All event and booking endpoints require a bearer token from login.

| Method and route | Behavior |
| --- | --- |
| `POST /api/auth/register` | Register a customer with email and password. |
| `POST /api/auth/login` | Return a session token and public account fields. |
| `GET /api/auth/me` | Read the authenticated account. |
| `GET /api/events` | List upcoming events. |
| `GET /api/events/search` | Filter upcoming events by text, date, and price. |
| `GET /api/events/manage` | List all events for admins. |
| `POST /api/events` | Create an event as an admin. |
| `PUT /api/events/:id` | Update event details as an admin. |
| `DELETE /api/events/:id` | Delete an event without booking history as an admin. |
| `POST /api/events/:id/add-seats` | Add seats as an admin with a positive integer `seats`. |
| `POST /api/events/:id/book` | Book a positive integer number of `tickets`. |
| `GET /api/bookings/me` | List the signed-in user's bookings. |
| `POST /api/bookings/:id/cancel` | Cancel an eligible booking owned by the signed-in user. |

## Design decisions to discuss

Both event read endpoints require a bearer token. `GET /api/events` returns events that start after the current time, earliest first. `GET /api/events/search` also accepts `name`, `venue`, `category`, `from`, `to`, `minPrice`, and `maxPrice`. Text filters match substrings using SQLite's lowercase comparison. Date bounds are inclusive and accept ISO 8601 timestamps. Price bounds are inclusive and use major currency units, so `25.00` matches `priceCents: 2500`. All supplied filters apply together. Category uses the same case-insensitive substring matching as name and venue. Reversed date or price bounds return HTTP 200 with an empty list. Malformed date or price values return HTTP 400.

- Public registration always assigns the customer role. SQLite stores a salted scrypt password hash and the response contains only public account fields. A separate provisioning command creates admin accounts.
- The authentication middleware hashes the bearer token with SHA-256 and looks up an unexpired session in SQLite. It loads the current account and role for each protected request and exposes them through `response.locals.user`. SQLite stores only the token digest and session metadata.
- SQLite stores integer minor currency units. Each booking stores its purchase total so later event price changes do not rewrite receipts.
- Booking and cancellation use transactions that update both inventory and the booking record. The booking write checks availability and the event start time, and the cancellation write checks ownership, confirmed status and start time before refunding seats.
- The delete behavior rejects deletion if an event has booking history, preserving receipts and cancellation eligibility. Admins manage seat additions through the dedicated inventory endpoint.
- The frontend uses a login response with a token and user, event objects with a price in minor units, and a separate admin listing endpoint so admins can manage past events. The admin listing is an addition to the required API routes.

## Test report

### Follow-up regression verification

On Node 24.16.0, the full suite passed **32 checks** and the standard production build passed with Vite 6.0.0 after a lockfile-based dependency install. The added API tests cover malformed event fields, invalid and overflowing seat additions, missing and invalid authentication, customer access to admin routes, unknown events, and deletion with confirmed or cancelled booking history.

A SQLite trigger forced the booking insert to fail after the seat update. The API returned 500, the transaction restored the original inventory, no booking was recorded, and a retry succeeded after removing the test trigger. A separate two-customer scenario verified that a stale last-seat request receives 409 with an unavailable-ticket error and that the refreshed list shows zero seats. Source review confirmed that the client displays the API error and requests updated availability. The current desktop and mobile flows were not rerun in the browser because a saved permission or managed policy blocks the local preview origin. Earlier browser results remain below.

### Final assessment audit

At the start of the audit, `main` was one README-only commit ahead of midnight-blue release `95098af`. Codex opened the four committed screenshots and checked the assessment title, midnight-blue styling, and three-line toggle at desktop and phone widths. The screenshots show the event list, an active confirmed booking, and the admin controls using local demo data. The audit changes only unavailable-event controls, which are not shown in these screenshots.

| Brief requirement | Implementation and audit evidence |
| --- | --- |
| Persistent SQLite and token authentication | The server opens a file-backed SQLite database. Registration and login tests cover customer-only signup, password hashing, bad credentials and bearer-token validity and expiry. |
| Event list and search | Both endpoints require a token. Tests verify the upcoming-event cutoff and text, date and price filters individually and together. |
| Admin event management | Create, update, delete and add-seats routes require an admin. Tests cover create, update, deletion of an unbooked event, stock additions and duplicate codes on create and update. An event with booking history is retained so its records remain accessible. |
| Ticket purchase and availability | SQLite transactions record the customer, event, quantity, total at purchase, booking time and status alongside seat changes. Tests cover invalid quantities, overbooking, started events, purchase-price preservation and two requests for the last seat. |
| Booking list and cancellation | Tests verify ownership, the exact event-start cutoff, restoration of seats and rejection of a second cancellation. |
| React, HTML5, CSS3 and Tailwind frontend | Source review confirmed sign-up, sign-in, event browsing and filters, quantity and price preview, My Bookings and cancellation, and all four admin actions. A static React render check failed on the old hidden booking control and passed after the fix for available, sold-out and started events. |
| Verification scope | Codex ran the final API suite and production build from the audited source. All 32 checks passed and Vite 6.0.0 built successfully. The managed browser still blocks the local preview origin, so the latest stale-seat scenario is verified by API testing and source review; earlier desktop and mobile browser evidence remains recorded below. |

### Submission verification

| Check | Result |
| --- | --- |
| Earlier fresh clone at `033dbf6` | Varun verified that `npm ci` succeeded, all 20 tests passed, and `npm run build` passed on retry after a local filesystem permission error. |
| Current fresh clone based on `5667a4d` plus the final patch | `npm ci`, all 20 tests, and `npm run build` passed on Node 24.16.0. |
| Public repository access | Varun verified that the public repository URL returned HTTP 200 without GitHub authentication. |
| Independent test run | Codex matched the app and test sources against GitHub and ran `npm test` on Node 24.16.0. All 20 checks passed, including admin event management, customer search, booking, cancellation, and seat restoration. |
| Local preview | Codex compiled and started an offline preview with local demo accounts and events. The SQLite database and demo credentials are outside the repository. |
| Codex browser recheck | In the fresh clone, Codex verified admin event creation, customer sign-up and sign-in, a two-ticket booking and cancellation. At 390px, the three-line menu worked and the page had no horizontal overflow. |
| Label fix | The patch restores the rupee sign and separators that had been saved as `?` and replacement characters in `client/screens.jsx`. `npm test` passed all 20 tests and `npm run build` passed with the fix applied. |

The event management and booking tests initially returned 404. After implementation, all 20 checks passed, including inventory restoration, cancellation retries, and preserving the original purchase total.

Event listing and search Red commit captured the missing routes. The previous eight checks passed and the new assertions received 404 instead of 401 or 200. After implementation, `npm test` on Node 24.16.0 passed all 18 checks, including each filter in isolation and all filters together.

| Check | Observed result on December 11, 2026 |
| --- | --- |
| Registration HTTP test on Node 24.16.0 | Red returned 404. Green passed with 201 and the expected customer-only response fields. |
| Registration SQLite test on Node 24.16.0 | Red reached the unimplemented registration function. Green passed and verified that SQLite stored a scrypt hash. |
| Additional registration checks on Node 24.16.0 | Passed invalid-email and duplicate-email rejection, persistence after reopening SQLite, and hash recomputation. |
| Login and authentication suite on Node 24.16.0 | Red reproduced route-missing 404 responses. Green passed all five tests with zero failures, including both registration tests, login success, identical 401 errors for bad credentials, and valid, missing, invalid, and expired bearer tokens. |
| Event creation suite on Node 24.16.0 | Red commit captured three tests that returned 404 while the route was missing. After implementation all eight tests passed. The admin received 201 and the saved SQLite row matched the response, the customer received 403, and a request without a token received 401. |
| Frontend request helper with stubbed fetch | Passed three checks covering the bearer token and JSON body, API error propagation, and an empty 204 response. |
| Dependency installation | Succeeded with Node 24.16.0 and npm 11.13.0. |
| Production build | Passed with Vite 6.0.0. |
| Browser smoke test | Verified customer sign-in, event search, booking and cancellation, and admin seat additions. |
| Git bundle | Not included. Submission uses the public repository URL. |

Varun recorded the original registration Red checkpoint locally as `7e39e3f`. The rewritten public GitHub history records that checkpoint as `19a5003`. ChatGPT Codex reproduced both Red failures from the original local checkpoint and reran `npm test` after implementation. Both registration tests passed.

## My AI Usage

I used ChatGPT/Codex throughout this assessment, but I directed the requirements, reviewed the results, chose the final design, and decided which changes to accept. I worked milestone by milestone so that each request named the behavior, important edge cases, and the evidence I expected. When the workspace could edit source files but could not write Git metadata, I ran the supplied Git commands locally and returned the commit hashes so the Red → Green workflow could continue.

| Area | What I asked Codex to help with | What Codex contributed | How I reviewed or verified it |
| --- | --- | --- | --- |
| Assessment interpretation and planning | Treat the assessment PDF as the source of truth, inspect the existing project and Git history, use Express/TypeScript, persistent SQLite, React and Tailwind, and keep decisions simple enough to explain in an interview. | Broke the brief into registration, authentication, event management, search, booking, cancellation, frontend and submission milestones. | I continued one stage at a time and corrected the scope when records or claims did not match what had actually happened. |
| Registration TDD | Verify the existing Red checkpoint, make public signup always create a customer, store a salted scrypt hash, and never return password data. | Implemented and tested registration validation, email normalization, customer-only roles, hashing, duplicate rejection and persistence. | I committed locally when Git writes were blocked. The original local Red commit is `7e39e3f`; the rewritten public-history checkpoint is `19a5003`. |
| Login and authentication | Test valid login, identical generic `401` responses for a wrong password and unknown email, and valid, missing, invalid and expired bearer tokens. | Added scrypt verification, expiring random sessions, hashed token storage and reusable authentication middleware. | The suite verifies each token case and confirms that responses do not expose password hashes. |
| Events and search | Require admins for event writes; reject duplicate normalized codes; list only upcoming events; support name, venue, category, date and price filters, including a combined-filter case. | Implemented event creation, update, deletion, seat additions and authenticated listing/search with parameterized SQLite queries. | Tests cover authorization, malformed data, duplicates on create and update, unknown events, inclusive bounds, combined filters and the documented reversed-range behavior. |
| Booking and cancellation | Validate quantities, reject overbooking and started events, preserve the purchase price, scope bookings to their owner, restore seats once, and handle competing requests for the final seat. | Implemented transactional booking and cancellation with ownership, status and start-time checks. | Regression tests cover zero, negative and fractional quantities, insufficient seats, price changes, ownership, cancellation cutoff, repeat cancellation, last-seat competition and rollback after a forced booking-insert failure. |
| Frontend flows and usability | Build signup, login, event search, booking, My Bookings and admin screens. Show clearer location, date, time and price information, a live ticket total, multiple demo events, disabled unavailable booking controls, and clear errors. | Connected the React SPA to the real API and refined the customer and admin interfaces. | I reviewed the running application and requested targeted corrections when information or controls were unclear. Demo data remains local and is not committed. |
| Visual design and responsive behavior | Preserve the title “Event Ticket Booking System,” use a distinctive midnight-blue design, and provide a three-line navigation toggle on both desktop and mobile. | Refined typography, spacing, responsive layout and navigation, and produced desktop and phone evidence. | I rejected the earlier green screenshots because they did not match the selected build and requested matching midnight-blue screenshots. |
| Verification and documentation | Run tests and the production build, audit the assessment edge cases, capture screenshots, document setup/admin creation/API decisions, and disclose AI use accurately. | Added regression tests, the test report, screenshots, setup instructions, design decisions, prompt-record checklist and submission notes. | The final rerun passed 32/32 tests and the Vite production build. I required claims to distinguish current evidence, earlier browser checks and anything blocked by the environment. |

I used specific follow-up prompts to review the application against the assessment. I asked for clearer event locations, dates, times and prices, a live ticket total, and a three-line navigation toggle on desktop and mobile. I selected the midnight-blue design and identified that earlier screenshots showed a different version. I then requested matching screenshots and a final audit covering invalid quantities, duplicate codes, booking ownership, cancellation cutoffs, transaction rollback and competing requests for the last seat.

The [test report](#test-report) records the evidence, including the 32 passing checks, production build, prior desktop/mobile browser flows, and the current browser-access limit. The [conversation export checklist](prompts/README.md) lists the supplied ChatGPT/Codex records and the complete sessions still required by the assessment.

### Personal reflection

My main learning was how to turn a broad requirement into specific changes and review the result. As I used the app, I identified details that affected clarity and asked for targeted improvements. The screenshot mismatch reinforced the importance of checking that the repository, running application, and submission evidence represent the same version. Giving the AI a specific behavior and a way to verify it made the work more reliable—for example, requiring the same login error for both invalid credential cases and a combined search test that would fail if any filter were ignored. I am reviewing the authentication, booking transaction and cancellation decisions so I can explain them in the interview.

## Submission checklist

- [x] Express and TypeScript API with persistent SQLite.
- [x] Customer registration and login with hashed passwords and expiring bearer tokens.
- [x] Protected event listing and combined search filters.
- [x] Admin create, update, delete and add-seat flows with duplicate-code protection.
- [x] Transactional booking, customer-owned history and one-time cancellation seat restoration.
- [x] Regression coverage for malformed input, authorization, booking rollback, history-safe deletion and last-seat competition.
- [x] Responsive midnight-blue React/Tailwind SPA with assessment title and three-line desktop/mobile navigation.
- [x] Four matching screenshots covering events, confirmed booking, admin management and phone layout.
- [x] Setup, admin provisioning, API, design-decision and test documentation.
- [x] Final automated verification: 32/32 tests and production build passed.
- [x] Public repository is the submission deliverable: https://github.com/Damavarun/incubyte-event-ticket-booking
- [ ] Replace the partial prompt records with complete original exports or complete public share links for the two actual conversations: **Build TDD Ticket Booking App** and **Event Ticket Booking System build and final submission audit**.
- [ ] Before publishing any transcript, remove the earlier GitHub device login code and only the other redactions permitted by the assessment.
- [ ] Review and approve the personal reflection above in your own words.
- [ ] Submit the assessment form yourself.

