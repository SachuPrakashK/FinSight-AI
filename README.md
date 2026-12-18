# FinSight AI · Milestone 5

This workspace contains a React/Vite frontend, an Express API, PostgreSQL through Prisma and shared TypeScript contracts. The dashboard is a database-backed financial overview. Use Transactions, Accounts and Categories for manual financial management. Use Budgets to track spending limits and Savings Goals to record virtual allocations. See [Milestone 4 QA](MILESTONE-4-QA.md) for the API, data handling, reporting rules and limitations.

## Budget and goal planning

The React pages in `frontend/src/features/planning` use contracts in `shared/src` and authenticated Express routes in `backend/src/planning`. Database definitions, upgrades and demo scripts live in `backend/prisma`. See the [implementation plan](MILESTONE-5-IMPLEMENTATION-PLAN.md), [tracker](MILESTONE-5-IMPLEMENTATION-TRACKER.md) and [verification report](MILESTONE-5-QA.md).

For the upgrade from 4.1.1, back up PostgreSQL and run the installation and migration commands below. Migration `20261218150000_planning` adds planning tables and extends the internal notification destination constraint. Existing ledger rows remain the source for budget totals. Use the seed only for demo installations. It adds twelve budgets and seven goals with stable IDs.

### Reading a budget

Monthly plans begin on the first day of a month. Custom windows include both dates. The reporting calendar uses the saved time zone. Expense totals include matching split shares, subtract refunds on their own date and count transfer fees in overall spending. Deleted entries, income and transfer principal are excluded. A parent category includes its immediate children. Account and currency filters apply before summation. Each currency stands alone.

Net spending can be negative. Utilization uses the larger of zero and net spending. A monthly plan with rollover adds the previous month's unspent positive limit, including any earlier carry. Overspending carries zero. Restoring a monthly plan resets carry. Changing a ledger entry recomputes history. Monthly limit edits normally take effect next month, with an explicit current-month option. To change scope, duplicate into a distinct scope or archive first. The summary uses the unrestricted monthly plan or a sole eligible plan to avoid adding overlapping limits.

After two elapsed days, projected spending equals utilized spending times calendar days in the period divided by elapsed days. A warning indicates the projection exceeds the available limit. This estimate can fluctuate with infrequent purchases.

### Recording savings

An allocation is a planning record. No money moves, even when you associate an account. Contributions add to the initial allocation and withdrawals reduce it. Corrections preserve superseded records. The end-of-day balance must remain nonnegative throughout history. Overfunding is allowed. Falling below the target reopens a completed goal.

Required monthly savings divide the remaining target by the inclusive number of calendar months through the deadline, rounded up to four decimal places. The gap is planned minus required. The average uses net allocations over all calendar months since the first deposit, including idle months. With a deadline and at least two calendar months of positive average progress, the estimate rounds the remaining months up to a month end. Estimates assume no interest or investment return. The app omits a required rate for an outstanding goal with an expired or missing deadline.

### API and scheduled reminders

Use `/api/v1/budgets` or `/api/v1/goals`. GET the collection, `/summary` or `/:id`. Filter with `currency`, `accountId`, `q`, `status`, `page` and a budget reporting `date` in YYYY-MM-DD form. Lists show twelve plans per page. GET `/:id/transactions` or `/:id/contributions` for twenty records per page. POST creates a plan, PATCH replaces editable fields and POST to `/:id/archive` or `/:id/restore` changes availability. Budget duplication accepts a full definition at `/:id/duplicate`. Goals also accept POST to `/:id/pause`, `/:id/resume` and `/:id/contributions`. Use PATCH on an individual contribution to correct it. Send decimal amounts as strings. Writes require the session, CSRF protection and a unique `Idempotency-Key` reused for retries of the same request.

Enable budget and goal alerts in Profile and on individual plans. Ledger changes check current thresholds. Savings milestones use one notification per goal and milestone. After building, schedule `npm run reminders -w backend` daily from the project root with the backend environment. The command processes users in batches of 50 and checks ending periods, carry, deadlines and monthly contribution prompts. Retries use unique event keys. Monitor exit status and retry failed runs. There is no built-in scheduler. A missed month may miss its prompt.

Set `QA_SCREENSHOTS=1` for planning screenshots under `qa/5`. Run `node --test frontend/tests/planning.test.mjs` after building for a focused browser check using the test environment below.

### Upgrading to 4.1.1

Only English (`en`) and Hindi (`hi`) are supported. English is the default for new profiles, absent or invalid local preferences, and missing strings. A signed-in preference overrides local storage. Both profile update endpoints reject unsupported languages with HTTP 400. Migration 20261216200000_language_and_alerts normalizes both preference columns, adds check constraints and disables obsolete language catalog entries. It retains user accounts and ledger data.

The profile menu links to account preferences, security and notification settings. Alerts store event keys, a priority, restricted metadata and optional internal destinations. Search matches translated titles, descriptions and interpolated account names. Account names are matched case-insensitively before pagination, within the current user, category, status and priority filters. Changing language re-renders existing alerts. Security events cannot be muted. Notification writes share the originating database transaction, so a database failure rolls back the entire operation. Delivery is in-app only.

See [the 4.1.1 verification report](MILESTONE-4.1.1-QA.md). Set QA_SCREENSHOTS=1 during browser tests to write synthetic examples under qa/4.1.1. Use QA_ENGINE=firefox or QA_ENGINE=webkit with an installed Playwright runtime for additional coverage.

### Upgrading from Milestone 3

Back up your database, stop development servers, then run `npm ci`, `npm run db:generate` and `npm run db:deploy` before restarting with `npm run dev`. No reset is needed. The optional demo upgrade adds new examples once. Receipts use the same PostgreSQL connection and need no separate storage keys. Enter debts as negative balances. Never enter banking credentials.

## Local installation

The workspace includes profile settings at `/profile` and in-app notifications at
`/notifications`. The sign-in screens use the local SVG in `frontend/public/auth-growth.svg`.
Profile settings use the existing `GET/PATCH /api/v1/users/me` API. Registered email
is read-only. The authenticated `GET/POST/DELETE /api/v1/users/avatar` endpoint
accepts JPEG, PNG and WebP uploads up to 630,000 bytes from the browser, with a
4096-pixel dimension limit and a 16-million-pixel decode limit. Sharp re-encodes
images to 256×256 WebP without preserving metadata. PostgreSQL stores the result
and replaces or removes it atomically. No separate storage credentials are required.

The notification API under `/api/v1/notifications` provides paginated history,
unread counts, per-item actions, read-all and preferences. Supported categories
include budgets, goals, accounts, transactions, profile updates, system and security. Security alerts are always
enabled. The notification bell refreshes periodically and after ledger changes.
Notifications are delivered in the app. Deploy the Prisma migrations before
starting this version. The existing demo seed provides planning examples alongside 32 baseline notification records including an urgent MFA change, profile photo changes and preference updates
without duplicating them on repeat runs.

Tested with Node 24, npm workspaces and PostgreSQL 17. Run commands at the repository root. In PowerShell, use `npm.cmd` if script execution is restricted.

1. Run `npm ci`.
2. Copy `.env.example` to `backend/.env`. The API, Prisma CLI and seed run in the backend workspace. Keep real values out of Git.
3. Create a dedicated development database and set `DATABASE_URL` to its PostgreSQL connection URL. Generate independent values for `SESSION_SECRET` and `TWO_FACTOR_ENCRYPTION_KEY`. Run the following twice and use a different output for each.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

4. Initialize and start the application.

```sh
npm exec -w backend -- prisma validate
npm run db:generate
npm run db:deploy
npm run dev
```

Visit [localhost](http://localhost:5173). Vite forwards `/api` to port 3001. Use the same hostname consistently. If you change `API_PORT`, update the proxy in `frontend/vite.config.ts`. The health endpoints are `/api/v1/health` and `/api/v1/health/database`.

Use `npm run db:migrate` only when developing schema changes against a disposable development database. Deploy committed migrations with `npm run db:deploy`. The initial migration is preserved. The second adds pending enrollment fields and a deactivation timestamp. The obsolete empty folder was moved outside the migrations directory after Prisma rejected it with P3015. Before upgrading any existing installation, inspect its `_prisma_migrations` history for `20261118000000_initial` and reconcile any legacy migration with its original SQL. No historical deployment database was supplied.

### Optional demo data

Use a disposable development database. Set `SEED_DEMO_PASSWORD` to a unique 12–128 character password. Optionally set `DEMO_EMAIL` (default `demo@example.test`) and `DEMO_DATE` (ISO date, default today in India). Run `npm run db:seed` and sign in as FinSight Demo.

The seed creates six INR accounts, 26 categories, ten tags and 12 complete months of transactions plus the anchor month through the chosen date. For the verified 210-transaction example use `DEMO_DATE=2026-12-15`. Select December 1–15, 2026 in Custom dates to inspect that period later. The bank names represent sample data only.

A second run leaves the demo snapshot and password untouched. An email already associated with a different user, including an older demo, causes a refusal. Use a fresh database or unused demo email. Production mode rejects seeding.

## Dashboard

The protected root route fetches a single `GET /api/v1/dashboard` response. Use the date, account and currency selectors above the cards. Refresh re-reads the current filter. The update time reflects the browser's last successful fetch. The current account balance stays independent of the activity dates. The activity period follows the saved time zone, defaulting to Asia/Kolkata.

| Query field | Meaning                                                                                                                 |
| ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| period      | today, week, month (default), lastMonth, three, six, year, lastYear or custom                                           |
| start, end  | Required only for custom. Inclusive YYYY-MM-DD, from 1900 through 9998, maximum 366 days                                |
| currency    | Three uppercase letters. Preferred account currency when available, otherwise the first account's currency              |
| account     | One current or archived account belonging to the session owner. When the currency is omitted the account determines it. |

For example, `/api/v1/dashboard?period=custom&start=2026-12-01&end=2026-12-15&currency=INR`. No user ID is accepted. A currency selection resets the account filter. No foreign exchange conversion is applied.

The API returns decimal strings, eight recent transactions at most, category shares, period comparisons, account distribution and deterministic financial insights. ApexCharts loads on demand. Use the chart legends to toggle series, expand the value lists for precise figures, and page through daily spending in blocks of 31 days. A dash represents an undefined savings rate. Percentage changes are omitted without a nonzero baseline. Current liabilities are negative. See [Milestone 3 QA](MILESTONE-3-QA.md) for the calculation rules and verification scope.

## Environment and providers

| Setting                                                        | Use                                                                                                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| NODE_ENV                                                       | development locally, test for isolated tests, production on the server                                                                |
| FRONTEND_ORIGIN                                                | Exact browser origin without trailing slash. Defaults to http://localhost:5173. Use HTTPS in production.                              |
| API_PORT                                                       | Express port, default 3001                                                                                                            |
| DATABASE_URL                                                   | PostgreSQL URL for application and migration commands                                                                                 |
| SESSION_COOKIE_NAME                                            | Defaults to finsight_session                                                                                                          |
| SESSION_SECRET                                                 | Independent random HMAC key, at least 32 characters in production                                                                     |
| TWO_FACTOR_ENCRYPTION_KEY                                      | Stable 32-byte AES key in hex or padded base64. Back it up securely before enrollment.                                                |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL    | Google web client and exact registered callback                                                                                       |
| EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASSWORD, EMAIL_FROM | SMTP server, port, credentials and verified sender                                                                                    |
| VITE_API_ORIGIN                                                | Leave empty for same-origin routing. Overrides belong in frontend/.env or the build environment. Never put secrets in Vite variables. |
| TEST_DATABASE_URL, CHROME_PATH                                 | Export these to the test runner's shell for full coverage.                                                                            |

Register the Google callback at `http://localhost:5173/api/v1/auth/google/callback` for the default proxy or the corresponding HTTPS URL in production. The callback checks state and PKCE, verifies the ID token audience and verified email, and looks up Google's subject ID. Matching email alone cannot link an existing account. Cancellation and errors return to the configured login page. Google and password sign-in share the MFA decision.

SMTP uses implicit TLS on port 465 and requires STARTTLS on other ports in production. Messages use the preferred language. Verification links last 24 hours and reset links last one hour. Each link can be consumed once. Reset also invalidates other reset links, sessions, pending setups and outstanding MFA challenges. An active second factor survives password reset. Registration permits sign-in before verification. Forgot-password and resend responses intentionally conceal whether the account exists. In development, undelivered links can appear in API responses. Keep development isolated and never expose it publicly.

## Authentication

- `backend/src/auth` owns validation, cookies, sessions, HTTP handlers, OAuth, email and MFA. The API lives under `/api/v1`. User routes take ownership from the session.
- Argon2id protects passwords. Sessions expire after 30 days and use opaque HTTP-only cookies with SameSite=Lax and Secure in production. A separate readable CSRF cookie supplies the matching request header for authenticated JSON writes. Session and one-time token lookups use HMAC digests.
- Visit `/account` to enroll, disable MFA or sign out on one or all devices. Password users re-enter their password. Google-only users need a session created in the last five minutes. Scan the QR code and enter the six-digit code within ten minutes. Only the initiating session can activate the encrypted pending secret at `/auth/2fa/enroll`. Save the ten recovery codes immediately. Only hashes remain in the database.
- Sign-in challenges last five minutes. `/auth/2fa/verify` accepts an authenticator code or a ten-character recovery code. A PostgreSQL transaction locks the user, consumes the challenge and any recovery code, creates the session and records the login before cookies are issued. Disabling requires a current authenticator code. Keep your authenticator available even if you use a recovery code.
- React Hook Form and Zod handle forms. React Query restores sessions. English and Hindi use an English default, a local preference and the authenticated database preference. The selector updates the document language.

## Verification

Use a separate empty local PostgreSQL database named `finsight_test`. Export `TEST_DATABASE_URL` using localhost or 127.0.0.1 without URL parameters. In a dedicated test shell set `DATABASE_URL` to that same test URL for migration deployment. Set `CHROME_PATH` to a local Chrome or Chromium executable. Browser tests launch headless through Playwright Core.

```sh
npm ci
npm run db:generate
npx prisma validate --schema backend/prisma/schema.prisma
npm run db:deploy
# With SEED_DEMO_PASSWORD set in the isolated development shell
npm run db:seed
npm run db:seed
npm run typecheck
npm run lint
npm run test
npm run format:check
npm run build
```

Check for skipped tests. The PostgreSQL and browser suites report skips when their environment variables are unavailable. Auth tests generate unique users and remove their own records. Google and SMTP use controlled mocks. Browser tests cover form behavior with mocked responses, a real authentication flow and a dashboard served by the Express API against isolated PostgreSQL. Keep VITE_API_ORIGIN unset for these tests. No live provider accounts are required for local tests.

## Production and Vercel

Build from the root with `npm ci` and `npm run build`. Serve `frontend/dist` as static files. Run migrations once, then start the compiled Express service with `npm run start -w backend`. Set production variables on the server. For Vercel static hosting, configure an external rewrite for `/api/:path*` to the deployed Express service preserving the path, cookies and query string. Route remaining client navigation to `/index.html`. Use the public frontend origin for the callback. This repository does not provision the backend, DNS, provider credentials or deployment-specific rewrites.

For the same-origin configuration leave `VITE_API_ORIGIN` unset. Configure the API rewrite ahead of the SPA fallback and preserve static assets. Follow the [Vercel rewrite guide](https://vercel.com/docs/routing/rewrites) and [Vite hosting guide](https://vercel.com/docs/frameworks/frontend/vite). Keep `DATABASE_URL`, OAuth secrets, session and MFA keys in the server environment. Use an HTTPS frontend origin and register the matching Google callback. Apply migrations with a migration-capable connection before rolling out the API. Check `/api/v1/health/database`, sign-in, cookie forwarding, logout and direct navigation to `/profile` and `/notifications` against the staging domain before release.

Production assumes one trusted reverse proxy. Restrict direct API access and verify forwarding headers before enabling traffic. Rate limits use process memory (12 attempts per IP per 15 minutes across limited auth routes). Add a shared limiter for multiple instances. Exclude cookies, OAuth query strings, link tokens and request bodies from proxy logs. Verify real SMTP delivery, Google sign-in, redirects, cookie forwarding and logout in staging before release. No live Vercel deployment or external delivery is claimed.
