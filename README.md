# Event Ticket Booking System

An Incubyte TDD kata that uses Express, TypeScript, SQLite, React, and Tailwind. Customers can find upcoming events, book tickets, and cancel eligible bookings. Admins can create and edit events, add seats, and delete events without booking history.

## Screenshots

These four screenshots show the final midnight-blue build running locally with demo data. Codex captured the event list, a confirmed booking, and admin management in the browser, plus the event list at 390px. The production build and all 20 tests passed.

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

Both event read endpoints require a bearer token. `GET /api/events` returns events that start after the current time, earliest first. `GET /api/events/search` also accepts `name`, `venue`, `category`, `from`, `to`, `minPrice`, and `maxPrice`. Text filters match substrings using SQLite's lowercase comparison. Date bounds are inclusive and accept ISO 8601 timestamps. Price bounds are inclusive and use major currency units, so `25.00` matches `priceCents: 2500`. All supplied filters apply together.

- Public registration always assigns the customer role. SQLite stores a salted scrypt password hash and the response contains only public account fields. A separate provisioning command creates admin accounts.
- The authentication middleware hashes the bearer token with SHA-256 and looks up an unexpired session in SQLite. It loads the current account and role for each protected request and exposes them through `response.locals.user`. SQLite stores only the token digest and session metadata.
- SQLite stores integer minor currency units. Each booking stores its purchase total so later event price changes do not rewrite receipts.
- Booking and cancellation use transactions that update both inventory and the booking record. The booking write checks availability and the event start time, and the cancellation write checks ownership, confirmed status and start time before refunding seats.
- The delete behavior rejects deletion if an event has booking history, preserving receipts and cancellation eligibility. Admins manage seat additions through the dedicated inventory endpoint.
- The frontend uses a login response with a token and user, event objects with a price in minor units, and a separate admin listing endpoint so admins can manage past events. The admin listing is an addition to the required API routes.

## Test report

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
| Verification scope | Codex ran `npm test` from an isolated copy on Node 24.16.0. All 24 checks passed and the offline frontend preview compiled. Existing browser checks and production build results are recorded below. This audit did not rerun browser automation or the standard production build. |

### Submission verification

| Check | Result |
| --- | --- |
| Earlier fresh clone at `033dbf6` | Varun verified that `npm ci` succeeded, all 20 tests passed, and `npm run build` passed on retry after a local filesystem permission error. |
| Current fresh clone based on `5667a4d` plus the final patch | `npm ci`, all 20 tests, and `npm run build` passed on Node 24.16.0. |
| Public repository access | Varun verified that the public repository URL returned HTTP 200 without GitHub authentication. |
| Independent test run | Codex matched the app and test sources against GitHub and ran `npm test` on Node 24.16.0. All 20 checks passed, including admin event management, customer search, booking, cancellation, and seat restoration. |
| Local preview | Codex compiled and started an offline preview with local demo accounts and events. The SQLite database and demo credentials are outside the repository. |
| Browser check on December 12, 2026 | Claude ran the customer and admin flows in headless Chromium at 1280px and 390px widths, on a clone of `5667a4d` with the label fix below. All scripted checks passed on that earlier design. |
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

For the final audit, I asked Codex to check each requirement against the repository and the submitted screenshots. Codex added and ran the booking and event regression tests, reproduced the missing unavailable-event button with a static React render check, and verified the disabled control after fixing it. The frontend-design skill provided UI guidance during refinement. Codex implemented the styling and interaction changes. I reviewed the city, date, time, price and live total, requested the three-line menu on both widths, and selected the midnight-blue version after spotting a mismatch with the earlier green screenshots.

For the final presentation, I asked ChatGPT Codex to restore the midnight-blue design and capture matching browser screenshots. Codex restored the frontend, verified the build and automated tests, and captured the customer and admin screens using local demo data.

For the last verification pass, I asked Claude to check the status of the submission. Claude found and fixed the garbled price and booking labels, ran the browser checks, captured the screenshots and updated this report. ChatGPT Codex applied the supplied patch to a fresh clone of the public repository, reran the tests and production build, and independently checked the customer and admin flows in the browser.

For the submission pass, I asked ChatGPT Codex to run and document the published build. Codex compared the local application and test sources with GitHub, compiled and started a local preview, seeded demo data locally, reran the API suite, and recorded my fresh-clone and unauthenticated access results separately. Local browser access was blocked, so no UI or screenshot results were recorded for this pass.

For the final UI review, I asked ChatGPT Codex to compare the public frontend with the local updates and keep the assessment title, booking flows and three-line menu. Codex retained the existing interactions, refined the responsive ticket programme layout, added keyboard focus handling for the menu, ran the API suite and compiled an offline frontend preview. The verification limits are recorded in the test report.

For event listing and search, I asked ChatGPT Codex to reuse the local Red tests and complete the TDD cycle on GitHub. Codex ran the Red suite, committed the tests, implemented both authenticated routes with parameterized SQLite queries, and verified the full Green suite.

| Session | What I asked for | Contribution and verification |
| --- | --- | --- |
| Separate planning chat in ChatGPT | Interpret the brief and prepare instructions for the build | Helped turn the brief into a build prompt. The complete chat export is pending. |
| Initial build in ChatGPT Codex | Map the brief and start test-first implementation | Drafted the requirements checklist and registration tests. Both registration tests reached their intended Red state. |
| Continuation in ChatGPT Codex | Check the existing repository, continue TDD, build screens, and document test and submission evidence | Reread the four-page brief, reran both existing Red tests, confirmed the Git write error, drafted the React screens and verified three request-helper behaviors. No commit was created. |
| Registration Green in ChatGPT Codex | Verify the Red commit, implement public registration, rerun both tests, and update the README | Verified Varun's Red commit, implemented the route and SQLite account storage, injected an isolated database into the HTTP test, and verified both tests and the additional registration checks above. |
| Login and bearer authentication in ChatGPT Codex | Write the Red login tests, then verify the checkpoint and implement login and reusable authentication | Varun committed the login Red tests. Codex verified the commit, observed the protected-route test fail before implementation, added credential checks and expiring SQLite sessions, and ran all five tests successfully. |
| Event creation in ChatGPT Codex | Test admin creation, SQLite persistence, and authorization before implementing the endpoint | Varun committed the Red tests. Codex verified the commit, added the event route with bearer authentication and an admin role check, and ran all eight tests successfully. |

### Personal reflection

I used ChatGPT/Codex to interpret the assessment, plan the implementation, write tests and code, troubleshoot setup issues, and verify the application. I also used Claude for a verification pass and screenshot work, and used the frontend-design skill during UI refinement.

I reviewed the running application and asked for specific improvements. These included clearer city, date, time and price information, a live booking total, multiple demo events, and a three-line navigation toggle on desktop and mobile. When the screenshots showed the green design, I identified the mismatch and requested the midnight-blue version with matching screenshots.

AI helped me work through implementation and environment problems, while the tests and browser checks provided evidence that the changes worked. I ran local Git commands when the agent could not write commits. This experience showed me the importance of checking AI output, keeping the published app and documentation consistent, and recording the assistance transparently.

See the [conversation export checklist](prompts/README.md).
