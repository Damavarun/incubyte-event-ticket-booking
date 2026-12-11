# Event Ticket Booking System

Incubyte TDD Kata for a ticket booking API and single-page app. Customer registration, login, bearer-token authentication, and admin event creation are implemented. The React and Tailwind screens are drafted against the planned API.

## Local checks

Use Node.js 22.13 or later. From the repository root, run:

```sh
npm install
npm test
npm run dev:client
npm run build
```

Vite forwards API requests to port 3000. The server entry point and admin provisioning command still need implementation. By default the Express app factory opens the persistent SQLite file at `data/tickets.sqlite`. The registration tests use isolated in-memory databases. End-to-end frontend flows require a successful dependency install and a running API.

Send a JSON object with `email` and `password` to `POST /api/auth/register`. Registration returns HTTP 201 with the new account's `id`, normalized `email`, and `role`. Invalid credentials return 400 and duplicate email addresses return 409.

Send the same fields to `POST /api/auth/login` to receive HTTP 200 with `{ token, user }`. The `user` contains the account's public fields. A wrong password or unknown email returns HTTP 401 with `Invalid email or password.` Send `Authorization: Bearer <token>` to `GET /api/auth/me` to retrieve the authenticated account. Tokens expire one hour after issue.

An admin can send `code`, `name`, `venue`, `category`, `startsAt` (ISO 8601), `priceCents`, and `availableSeats` as JSON to `POST /api/events` with a bearer token. The API saves the event in SQLite and returns HTTP 201 with its generated ID and event details. It returns 401 without a valid token, 403 for a signed-in customer, 400 for invalid event details, and 409 for a duplicate event code. Event codes are normalized to uppercase, and start times are stored in UTC.

## Design decisions to discuss

Both event read endpoints require a bearer token. `GET /api/events` returns events that start after the current time, earliest first. `GET /api/events/search` also accepts `name`, `venue`, `category`, `from`, `to`, `minPrice`, and `maxPrice`. Text filters match substrings using SQLite's lowercase comparison. Date bounds are inclusive and accept ISO 8601 timestamps. Price bounds are inclusive and use major currency units, so `25.00` matches `priceCents: 2500`. All supplied filters apply together.

- Public registration always assigns the customer role. SQLite stores a salted scrypt password hash and the response contains only public account fields. A separate provisioning command will create admin accounts.
- The authentication middleware hashes the bearer token with SHA-256 and looks up an unexpired session in SQLite. It loads the current account and role for each protected request and exposes them through `response.locals.user`. SQLite stores only the token digest and session metadata.
- SQLite will store integer minor currency units. Each booking will store its purchase total so later event price changes do not rewrite receipts.
- Booking and cancellation will use transactions that update both inventory and the booking record. The booking write will check availability and the event start time, and the cancellation write will check ownership and confirmed status before refunding seats.
- The proposed delete behavior rejects deletion if an event has booking history, preserving receipts and cancellation eligibility. Admins manage seat additions through the dedicated inventory endpoint.
- The frontend draft expects a login response containing a token and user, event objects with a price in minor units, and a separate admin listing endpoint so admins can manage past events. The admin listing is an addition to the required API routes.

## Test report

Event listing and search Red commit `6c93f53` captured the missing routes. The previous eight checks passed and the new assertions received 404 instead of 401 or 200. After implementation, `npm test` on Node 24.16.0 passed all 18 checks, including each filter in isolation and all filters together.

| Check | Observed result on December 11, 2026 |
| --- | --- |
| Registration HTTP test on Node 24.16.0 | Red returned 404. Green passed with 201 and the expected customer-only response fields. |
| Registration SQLite test on Node 24.16.0 | Red reached the unimplemented registration function. Green passed and verified that SQLite stored a scrypt hash. |
| Additional registration checks on Node 24.16.0 | Passed invalid-email and duplicate-email rejection, persistence after reopening SQLite, and hash recomputation. |
| Login and authentication suite on Node 24.16.0 | Red reproduced route-missing 404 responses. Green passed all five tests with zero failures, including both registration tests, login success, identical 401 errors for bad credentials, and valid, missing, invalid, and expired bearer tokens. |
| Event creation suite on Node 24.16.0 | Red commit `64ecb0c` captured three tests that returned 404 while the route was missing. After implementation all eight tests passed. The admin received 201 and the saved SQLite row matched the response, the customer received 403, and a request without a token received 401. |
| Frontend request helper with stubbed fetch | Passed three checks covering the bearer token and JSON body, API error propagation, and an empty 204 response. |
| Dependency installation | Failed with ENOTFOUND for the npm registry. Existing machine dependencies allowed the registration tests to run. |
| Production build | Could not start because Vite was unavailable. |
| Browser smoke test, screenshots, clean checkout and Git bundle | Pending. |

Varun recorded the registration Red checkpoint locally as `7e39e3f`. ChatGPT Codex verified that commit on `main`, reproduced both failures, and reran `npm test` after implementation. Both tests passed.

## My AI Usage

For event listing and search, I asked ChatGPT Codex to reuse the local Red tests and complete the TDD cycle on GitHub. Codex ran the Red suite, committed the tests, implemented both authenticated routes with parameterized SQLite queries, and verified the full Green suite.

| Session | What I asked for | Contribution and verification |
| --- | --- | --- |
| Separate planning chat in ChatGPT | Interpret the brief and prepare instructions for the build | Helped turn the brief into a build prompt. The complete chat export is pending. |
| Initial build in ChatGPT Codex | Map the brief and start test-first implementation | Drafted the requirements checklist and registration tests. Both registration tests reached their intended Red state. |
| Continuation in ChatGPT Codex | Check the existing repository, continue TDD, build screens, and document test and submission evidence | Reread the four-page brief, reran both existing Red tests, confirmed the Git write error, drafted the React screens and verified three request-helper behaviors. No commit was created. |
| Registration Green in ChatGPT Codex | Verify the Red commit, implement public registration, rerun both tests, and update the README | Verified Varun's Red commit, implemented the route and SQLite account storage, injected an isolated database into the HTTP test, and verified both tests and the additional registration checks above. |
| Login and bearer authentication in ChatGPT Codex | Write the Red login tests, then verify the checkpoint and implement login and reusable authentication | Varun committed the login Red tests as `ab45491`. Codex verified the commit, observed the protected-route test fail before implementation, added credential checks and expiring SQLite sessions, and ran all five tests successfully. |
| Event creation in ChatGPT Codex | Test admin creation, SQLite persistence, and authorization before implementing the endpoint | Varun committed the Red tests as `64ecb0c`. Codex verified the commit, added the event route with bearer authentication and an admin role check, and ran all eight tests successfully. |

Personal reflection is pending Varun's own writing or confirmation. See [conversation export checklist](prompts/README.md).
