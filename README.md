# Event Ticket Booking System

Incubyte TDD Kata for a ticket booking API and single-page app. Customer registration is implemented. The React and Tailwind screens are drafted against the planned API.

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

## Design decisions to discuss

- Public registration always assigns the customer role. SQLite stores a salted scrypt password hash and the response contains only public account fields. A separate provisioning command will create admin accounts.
- SQLite will store integer minor currency units. Each booking will store its purchase total so later event price changes do not rewrite receipts.
- Booking and cancellation will use transactions that update both inventory and the booking record. The booking write will check availability and the event start time, and the cancellation write will check ownership and confirmed status before refunding seats.
- The proposed delete behavior rejects deletion if an event has booking history, preserving receipts and cancellation eligibility. Admins manage seat additions through the dedicated inventory endpoint.
- The frontend draft expects a login response containing a token and user, event objects with a price in minor units, and a separate admin listing endpoint so admins can manage past events. The admin listing is an addition to the required API routes.

## Test report

| Check | Observed result on December 11, 2026 |
| --- | --- |
| Registration HTTP test on Node 24.16.0 | Red returned 404. Green passed with 201 and the expected customer-only response fields. |
| Registration SQLite test on Node 24.16.0 | Red reached the unimplemented registration function. Green passed and verified that SQLite stored a scrypt hash. |
| Additional registration checks on Node 24.16.0 | Passed invalid-email and duplicate-email rejection, persistence after reopening SQLite, and hash recomputation. |
| Frontend request helper with stubbed fetch | Passed three checks covering the bearer token and JSON body, API error propagation, and an empty 204 response. |
| Dependency installation | Failed with ENOTFOUND for the npm registry. Existing machine dependencies allowed the registration tests to run. |
| Production build | Could not start because Vite was unavailable. |
| Browser smoke test, screenshots, clean checkout and Git bundle | Pending. |

Varun recorded the registration Red checkpoint locally as `7e39e3f`. ChatGPT Codex verified that commit on `main`, reproduced both failures, and reran `npm test` after implementation. Both tests passed.

## My AI Usage

| Session | What I asked for | Contribution and verification |
| --- | --- | --- |
| Separate planning chat in ChatGPT | Interpret the brief and prepare instructions for the build | Helped turn the brief into a build prompt. The complete chat export is pending. |
| Initial build in ChatGPT Codex | Map the brief and start test-first implementation | Drafted the requirements checklist and registration tests. Both registration tests reached their intended Red state. |
| Continuation in ChatGPT Codex | Check the existing repository, continue TDD, build screens, and document test and submission evidence | Reread the four-page brief, reran both existing Red tests, confirmed the Git write error, drafted the React screens and verified three request-helper behaviors. No commit was created. |
| Registration Green in ChatGPT Codex | Verify the Red commit, implement public registration, rerun both tests, and update the README | Verified Varun's Red commit, implemented the route and SQLite account storage, injected an isolated database into the HTTP test, and verified both tests and the additional registration checks above. |

Personal reflection is pending Varun's own writing or confirmation. See [conversation export checklist](prompts/README.md).
