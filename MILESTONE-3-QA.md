# Milestone 3 · Financial dashboard QA

15 December 2026 · Windows, Node 24, Chromium and PostgreSQL 17

## Scope

The authenticated dashboard includes current balances, five summary cards, previous comparisons, recent transactions, ranked spending categories and deterministic financial insights. Five lazy-loaded ApexCharts show cash flow, expense composition, monthly spending, net savings and daily spending. A sixth visualization places signed balances around a common zero line. Each view has textual amounts. Reduced-motion preferences disable chart and skeleton animations. No transaction editing, bank synchronization, currency exchange or AI feature is included.

## Architecture and data isolation

- `backend/src/dashboard` separates routing, validation, local calendar periods, database access and Decimal calculations. The shared TypeScript contracts are in `shared/src/index.ts`.
- `GET /api/v1/dashboard` takes period, optional custom dates, account and currency. See README.md for the query contract. It rejects extra parameters including user IDs, unknown accounts and inconsistent currencies. It reads the user from the existing session. One repeatable-read transaction keeps widgets consistent.
- PostgreSQL aggregates activity by local calendar date, type and category. The API fetches up to eight recent records. Category and account lookups are scoped to the user. The current account list includes active accounts only. No schema changes were needed. Both existing migrations were deployed on a fresh isolated database. The existing user/date and account/date indexes were retained.
- `frontend/src/features/dashboard` contains the query hook, filters, formatting, cards, charts, widgets and responsive styling. TanStack Query separates users and filters, retains fresh results for one minute and removes dashboard entries on logout. HTTP responses use no-store. The interface supports English, Malayalam, Hindi and Tamil. Built-in category labels are translated. Custom names and transaction descriptions remain as entered.
- The development watchers were stopped to release locked Windows libraries during dependency installation and Prisma generation. The test runner now runs test files sequentially. After a 503 during a loaded regression run, password verification for MFA changes was moved before acquisition of the user lock. The transaction verifies the credential hash is unchanged, checks the live session and retains the existing one-time code and authorization checks.

## Financial rules

1. Money is aggregated as PostgreSQL numeric and Prisma Decimal with 50 significant digits. The API serializes amounts to four decimal places and percentages to two, rounded half up. Charts convert amounts to numbers for coordinates. Text values use the decimal strings and Intl formatting.
2. Income and expenses are positive amounts classified by transaction type. Transfers appear in recent records and do not enter cash flow. Net savings equals income less expenses. The savings rate is 100 times net savings divided by income. Zero income produces a null rate.
3. Change equals the difference divided by the absolute previous amount, times 100. Missing prior records and zero denominators suppress relative changes. Rate changes compare the displayed percentages in percentage points. Category percentages use total expenditure. Independent rounding can produce a small difference from 100%.
4. Dates are inclusive in the saved time zone, with Asia/Kolkata as fallback. PostgreSQL converts the start and following midnight separately to UTC. Weeks start Monday. This week, month and year run through today. Three and six months cover completed calendar months. Custom ranges are limited to 366 days.
5. Calendar months and years compare with the preceding calendar period through the corresponding day, clipped for shorter months. Other selections compare with the immediately preceding equal number of days. Monthly bars pair corresponding positions only when both ranges contain the same number of month buckets. Averages include zero and partial months. Daily spending pages show at most 31 dates.
6. Current balances sum signed values for one currency only. The visual scale is relative to the largest absolute balance. A period movement is inferred only when each account has an earlier transaction and its entire ledger reconciles with its opening and current balances, without transfers, unknown types or mixed currencies. No historical balance snapshots are fabricated.

## Demo and measurements

With `DEMO_DATE=2026-12-15`, two consecutive workspace seed commands each left one demo user, five accounts, 25 categories and 192 transactions across 13 calendar months. The initial month-to-date service read returned ₹88,500.00 income, ₹35,190.12 expenses, ₹53,309.88 net savings and 60.24% savings rate. Switching to year-to-date changed income to ₹1,067,500.00 and expenses to ₹511,204.19. Current balance stayed at ₹698,054.37.

A local service timing on this fixture measured about 422 ms for the first month query and 76 ms for a subsequent year query. These are individual observations, including runtime and database overhead. They do not establish a production latency target. Reconciliation aggregates the full selected account history. Profile this on larger ledgers before considering snapshots or additional indexes.

## Verification

| Check                | Local result                                                                                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm ci               | Passed after stopping the Vite watcher. npm reported dependency deprecations and blocked lifecycle scripts. Prisma generation, native hashing and the build ran successfully. |
| npm run db:generate  | Passed                                                                                                                                                                        |
| npm run db:deploy    | Passed on fresh isolated PostgreSQL 17. Applied 20261214000000_initial and 20261215000000_pending_mfa.                                                                        |
| npm run db:seed      | Passed twice. An independent automated check verified the demo password stayed unchanged and another user's email was refused.                                                |
| npm run typecheck    | Passed shared compilation, backend and frontend checks                                                                                                                        |
| npm run lint         | Passed both workspaces                                                                                                                                                        |
| npm run format:check | Passed                                                                                                                                                                        |
| npm run test         | 56 passed, 0 failed, 0 skipped. All 36 prior tests plus 12 dashboard backend and 8 dashboard Chromium tests.                                                                  |
| npm run build        | Passed shared, backend and frontend production builds. Vite reported a large lazy chart chunk.                                                                                |

The backend tests include an authenticated 23-hour day in New York, account and currency isolation, foreign account rejection, precise large balances, negative savings, missing history, transfer exclusion and zero income. The test database was local and the temporary container was stopped.

Chromium exercised a live Express and PostgreSQL dashboard with a fixed fixture. Tests covered loading, a controlled server error and retry, custom dates, chart and legend rendering, account filtering, empty USD activity, currency changes, manual refresh and sign-out. After the balance changed, signing in again in the same browser fetched the updated value. All four languages passed at 360, 390, 430, 768, 1024 and 1440 pixels. Assertions checked page and panel overflow, mobile navigation width, single-line amounts on the test rows and stable displayed income. Screenshot review caught narrow date labels, crowded Tamil filters and a wrapped amount. The corrected Tamil 360-pixel screen was visually rechecked.

## Limits and production considerations

- Desktop Chromium viewport emulation does not verify physical devices, Safari, Firefox, live SMTP, Google OAuth credentials or a hosted Vercel deployment. Provider tests use mocks.
- The chart bundle loads separately and includes selected ApexCharts modules. Vite measured 805.64 kB minified and 241.70 kB gzip, above its 500 kB minified warning threshold. Measure first dashboard load on lower-bandwidth devices before release.
- Current balances are stored account values. No live exchange rates, bank feeds or transfer direction model are assumed. The demo is a fixed snapshot after the first run. For a fresh date anchor, use a new dedicated demo email or an empty development database.
- Use the HTTPS, cookie, proxy and rate-limit deployment guidance in README.md. Review the chart dependency's license for the intended deployment. Milestone 4 has not been started.
