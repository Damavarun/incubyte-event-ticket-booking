# Event Ticket Booking System

Incubyte TDD Kata for a ticket booking API and single-page app. The repository is currently at the registration Red stage. The React and Tailwind screens are drafted against the planned API.

## Local checks

Use Node.js 22.13 or later. From the repository root, run:

```sh
npm install
npm test
npm run dev:client
npm run build
```

Vite forwards API requests to port 3000. The server entry point, persistent database, and admin provisioning command still need implementation. The test suite intentionally fails at this stage. Running the frontend requires a successful dependency install and a running API for end-to-end flows.

## Design decisions to discuss

- Public registration always assigns the customer role. A separate provisioning command will create admin accounts.
- SQLite will store integer minor currency units. Each booking will store its purchase total so later event price changes do not rewrite receipts.
- Booking and cancellation will use transactions that update both inventory and the booking record. The booking write will check availability and the event start time, and the cancellation write will check ownership and confirmed status before refunding seats.
- The proposed delete behavior rejects deletion if an event has booking history, preserving receipts and cancellation eligibility. Admins manage seat additions through the dedicated inventory endpoint.
- The frontend draft expects a login response containing a token and user, event objects with a price in minor units, and a separate admin listing endpoint so admins can manage past events. The admin listing is an addition to the required API routes.

## Test report

| Check | Observed result on December 11, 2026 |
| --- | --- |
| Registration HTTP test on Node 24.16.0 | Intentional Red. Received 404, expected 201. |
| Registration SQLite test on Node 24.16.0 | Intentional Red. Reached the unimplemented registration function. |
| Frontend request helper with stubbed fetch | Passed three checks covering the bearer token and JSON body, API error propagation, and an empty 204 response. |
| Dependency installation | Failed with ENOTFOUND for the npm registry. Existing machine dependencies allowed the registration tests to run. |
| Production build | Could not start because Vite was unavailable. |
| Browser smoke test, screenshots, clean checkout and Git bundle | Pending. |

Git staging failed with permission denied creating `.git/index.lock`. Branch `main` has zero commits. The registration sources and tests still reproduce the failing state.

## My AI Usage

| Session | What I asked for | Contribution and verification |
| --- | --- | --- |
| Separate planning chat in ChatGPT | Interpret the brief and prepare instructions for the build | Helped turn the brief into a build prompt. The complete chat export is pending. |
| Initial build in ChatGPT Codex | Map the brief and start test-first implementation | Drafted the requirements checklist and registration tests. Both registration tests reached their intended Red state. |
| Continuation in ChatGPT Codex | Check the existing repository, continue TDD, build screens, and document test and submission evidence | Reread the four-page brief, reran both existing Red tests, confirmed the Git write error, drafted the React screens and verified three request-helper behaviors. No commit was created. |

Personal reflection is pending Varun's own writing or confirmation. See [conversation export checklist](prompts/README.md).
