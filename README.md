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

### Earlier stage-review context

Two partial excerpts supplied by the project owner describe an earlier walkthrough that reported 24 checks and identified follow-up gaps across Stages 3–9. The planned Stage 4 behavior called for exact category matching, while the implementation uses case-insensitive partial matching. The assessment requires category search but does not specify exact versus partial matching, so the implemented behavior is retained, documented, and tested. The later verification below covers the reported malformed-input, authorization, seat-addition, booking-history deletion, transaction-rollback, and stale-availability gaps; the stale last-seat race is verified at the API level rather than through a browser race.

### Current verification (December 13, 2026)

On Node 24.16.0, the full suite passed **32 checks** and the standard production build passed with Vite 6.4.6 after a lockfile-based dependency install. `npm audit` and `npm audit --omit=dev` both reported zero vulnerabilities. The review also replaced two corrupted UI separator characters in booking and admin event details. The API tests cover malformed event fields, invalid and overflowing seat additions, missing and invalid authentication, customer access to admin routes, unknown events, and deletion with confirmed or cancelled booking history.

A SQLite trigger forced the booking insert to fail after the seat update. The API returned 500, the transaction restored the original inventory, no booking was recorded, and a retry succeeded after removing the test trigger. A separate two-customer scenario verified that a stale last-seat request receives 409 with an unavailable-ticket error and that the refreshed list shows zero seats. A browser smoke test on December 13, 2026 used an isolated temporary database and verified admin create, edit, add-seats and delete; customer registration and login; event search and no-result feedback; a two-ticket booking and total; cancellation and restored availability; a sold-out event with a disabled booking button; and the mobile navigation toggle and Escape behavior. The started-event disabled state remains covered by the earlier static React render check. The stale last-seat race was verified through API tests and source review, not through a browser race.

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

I used ChatGPT/Codex for requirements analysis, implementation, tests, debugging, UI refinement and submission documentation. I directed the work through successive prompts, ran local Git commands when the agent could not write Git metadata, reviewed the application, and requested corrections based on what I saw. I also used Copilot SDK in VS Code for a follow-up assessment review, corrected two corrupted UI separators, updated Vite, ran the final checks and documented remaining submission work. The contributions below distinguish my instructions and review from work performed by AI tools.

### Where I used AI

| Project section | My instructions and decisions | AI contribution and verification |
| --- | --- | --- |
| Assessment and scope | I supplied the brief and asked what to build, whether AI was permitted, whether payment processing or deployment was required, and what reviewers expected from the frontend. | Helped interpret the brief and turn it into a requirements checklist. Payment processing was excluded from scope and deployment remained optional. |
| Architecture and learning | I requested Express with TypeScript, persistent SQLite, React and Tailwind, clear naming, short readable functions, and explanations I could use to understand the project. | Proposed the component and database structure and explained authentication, transactions, validation, and the development stages. Later response-only stage explanations were learning walkthroughs. |
| Stage-by-stage walkthroughs | I asked whether each stage had been verified, then asked the AI to continue through Stages 3–9. I supplied two excerpts from those earlier exchanges. | ChatGPT/Codex explained the staged TDD plan and reported an earlier 24-check result with gaps then remaining. The excerpts are partial; the current test report records the later 32-check verification and the remaining browser and transcript limitations. |
| Registration | I asked for a failing HTTP test, customer-only public signup even when an admin role was submitted, salted password hashes, and public response fields. | Wrote tests and implementation for registration, validation, normalized email, duplicate rejection and scrypt hashing. I ran local commit commands when Git writes were blocked. Original local Red commit `7e39e3f` became `19a5003` in the corrected public history. |
| Login and protected routes | I requested valid login, identical generic errors for wrong passwords and unknown emails, expiring tokens, and checks for missing, invalid and expired tokens. | Implemented credential verification, hashed session-token storage, expiration and reusable authentication middleware. |
| Admin event management | I asked for admin creation with SQLite persistence, customer rejection, authentication checks, duplicate codes, event edits, seat additions and deletion rules. | Implemented role checks, event validation, normalized unique codes, UTC times, inventory updates and deletion protection for booking history. Tests cover the documented behavior. |
| Listing and search | I requested upcoming events and filters for name, venue, category, date and price, including an example where all filters must apply together. | Implemented parameterized queries and tests for individual and combined filters and inclusive bounds. Category partial matching and reversed-range behavior are documented in the design decisions. |
| Booking integrity | I asked about invalid ticket quantities, insufficient seats, started events and two customers requesting the last seat. | Implemented booking and inventory changes in a transaction and tests for the business rules, last-seat competition and rollback after a forced insert failure. |
| Booking history and cancellation | I requested customer-owned history, purchase-price preservation after event edits, cancellation before the start, and restoring seats once. | Implemented stored purchase totals and transactional cancellation. Tests cover ownership, cutoffs, repeated cancellation and inventory restoration. |
| Event information | I reviewed the initial card and requested clearer city, venue, date, time, price and seat information. I also requested three or four demo events. | Refined the card hierarchy, local time-zone display and INR formatting, and added local demo events. The database and demo credentials stay outside Git. |
| Booking experience | I requested a live ticket total and asked what customers would see when availability changed. | Added a quantity-based total preview, loading and empty states, booking feedback and inventory refresh on failed booking attempts. |
| Visual design | I requested a stronger theme, typography, spacing and consistent styling. I selected the midnight-blue design and retained the assessment title. | Implemented and refined the chosen frontend across sign-in, event, booking and admin screens. |
| Navigation and responsive layout | I asked for opening and closing navigation on desktop and mobile and then specified a three-line icon instead of visible menu text. | Added the toggle, accessible labels, expanded-state attributes, keyboard behavior and responsive navigation. |
| Screenshots and consistency | I identified that the green screenshots did not match the midnight-blue version I selected and requested replacement evidence. | Restored the selected frontend and captured matching event, confirmed-booking, admin and mobile screenshots. |
| Git and environment troubleshooting | I asked why local commands were blocked and requested a GitHub workflow. I installed and authenticated GitHub CLI locally and returned commit hashes and output. | Diagnosed permission, PATH, authentication and dependency issues and supplied commands. After an incorrect co-author address linked an unrelated GitHub account, I requested its correction. The corrected trailer identifies ChatGPT Codex without that account association. |
| Final audit | I requested a requirement-by-requirement review, additional edge cases, a fresh installation, tests, the production build, and a final checklist. | Added regression coverage, ran verification commands, and documented results and browser limitations. The test report above distinguishes current checks from earlier evidence. |
| README and chat records | I asked for setup instructions, admin setup, screenshots, AI disclosure, and an index of the supplied conversation links. | Drafted and updated the documentation and reviewed accessible chat records. Some supplied links contain only later portions, so complete-history verification remains pending. |
| Follow-up assessment comparison | I asked for every PDF requirement to be checked against the repository and for the remaining prompt-history and AI-usage work to be completed. | Copilot SDK in VS Code reviewed the assessment and repository, replaced two corrupted UI separators, updated Vite to 6.4.6 after dependency advisories, and verified the app with tests, a production build, an audit and a browser smoke test. It updated this checklist but did not invent missing transcripts. |

### How I prompted and reviewed

I moved from broad requests to specific acceptance criteria. For authentication, I asked for the same `401` response for both invalid credential cases. For search, I requested a combined-filter test. For booking, I asked what happens when two customers request the last ticket. For the UI, I identified the unclear location and date display, requested the live total, specified the three-line menu on desktop and mobile, and corrected the mismatch between the screenshots and selected design.

These are descriptions of my instructions and review decisions. AI assisted substantially with code, tests, debugging and documentation. The linked records and Git history provide supporting context.

### Personal reflection

My main learning was how to turn a broad requirement into specific changes and review the result. As I used the app, I identified details that affected clarity and requested targeted improvements. The screenshot mismatch reinforced the importance of checking that the repository, running application and submission evidence represent the same version. Asking for a specific behavior and a check for it made the process easier to review. I am reviewing authentication, booking transactions and cancellation so I can explain those decisions in the interview.

### Conversation records

The [assessment chat index](prompts/README.md) lists two supplied ChatGPT/Codex share links and the remaining export steps. These links and the AI-usage descriptions do not replace the complete, unedited conversation records required by the assessment.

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
- [ ] Provide the complete original conversation history for every AI session as unedited exports in `prompts/` or complete public share links. The two current share pages show only partial excerpts. See the [prompt-history checklist](prompts/README.md).
- [ ] Before publishing any transcript, remove the earlier GitHub device login code and only the other redactions permitted by the assessment.
- [ ] Review and approve the personal reflection above in your own words.
- [ ] Submit the assessment form yourself.

