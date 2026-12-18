# FinSight AI 4.1.1 stabilization report

18 December 2026 · Local release verification · English and Hindi

## Scope and corrections

The earlier checkpoint recorded 65 of 70 passing tests. An intermediate run reached 68. On the first desktop-to-mobile resize, Edge reported a 572px document in a 320px viewport. The 252px desktop margin persisted for a frame because the reduced-motion rule applied a tiny transition to every property. The rule now disables transitions. The tests still check the first resize without a delay.

The profile editor uses a localized photo picker with native keyboard access, persistent upload guidance and a visible focus ring. Preference switches retain checkbox semantics with a switch role and a forced-colors fallback. The notification dialog scrolls its list independently of its header and footer. Sidebar sections resist shrinking on short screens.

Search combines translated event matches with case-insensitive PostgreSQL JSON filtering on the account name before pagination. The same user, category, priority and status restrictions apply to both branches. New demo event keys cover an urgent MFA change, photo update, photo removal and changed preferences. No existing notification keys, schema or financial records needed replacement for this stabilization pass.

## Verification

| Area                                | Status     | Evidence                                                                                                                                                                                                                                                                    |
| ----------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install and database                | PASS       | Clean npm ci, Prisma client generation, schema validation, five migrations on isolated PostgreSQL 17 and repeated seed. The demo retained six accounts, 210 transactions and 32 notifications.                                                                              |
| Static checks and compilation       | PASS       | Root typecheck, lint, format check and production build.                                                                                                                                                                                                                    |
| Combined automated suite            | PASS       | 70 passed, 0 failed, 0 skipped in 114.97 seconds. [Complete test results](qa/4.1.1/results.txt)                                                                                                                                                                             |
| Edge integration                    | PASS       | Headless browser and a live Express API against PostgreSQL for dashboard, populated ledger, account and category forms, CSV, profile persistence, photo handling, notification search and actions. Auth includes controlled fixtures and real session tests.                |
| Additional browser checks           | PASS       | Compiled assets served locally with SPA fallback and Express in production mode. Dashboard, profile, notifications, accounts, categories and transactions at 360, 768 and 1440px in both languages. Includes notification pagination, metadata search and urgent filtering. |
| Keyboard and accessibility          | PASS       | Focused checks for Escape dismissal, bell focus restoration, Enter activation, Space on switches, persisted preferences, dialog boundaries and six desktop navigation links.                                                                                                |
| Local deployment architecture       | PASS       | Database health, valid sign-in and authenticated session lookup, Secure, HttpOnly and SameSite=Lax session attributes, allowed origin and rejection of a foreign-origin write.                                                                                              |
| Release archive                     | PASS       | Source and screenshots checked against the working tree. Environment example retained.                                                                                                                                                                                      |
| Vercel staging                      | BLOCKED    | No staging endpoint or deployment-specific API rewrite supplied. Local integration does not verify public DNS, reverse proxy headers, cookies through a hosted rewrite or hosted PostgreSQL connectivity.                                                                   |
| External and physical-device checks | NOT TESTED | Live Google and SMTP providers, physical mobile keyboards, screen readers and a full WCAG audit. No production deployment performed.                                                                                                                                        |

No mandatory suite failures remain. One additional WebKit probe reported a document wider than 360px during a desktop-to-mobile dashboard resize. A repeat measured exactly 360, 768 and 1440px at 120ms and after all five charts rendered in both languages. The transient result did not recur. Its cause remains unconfirmed.

## Browser evidence

The Edge width matrix covers 320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440 and 1920 CSS pixels. Coverage varies by interaction. The browser tests use synthetic accounts. See [73 fresh screenshots](qa/4.1.1/), [populated ledger](qa/4.1.1/transactions-en1280.png), [Hindi mobile entry](qa/4.1.1/entry-mobile-hi.png), [mobile preferences](qa/4.1.1/settings-mobile-en.png), [Hindi popup](qa/4.1.1/popup-mobile-hi.png) and [urgent alert](qa/4.1.1/urgent-en.png).

## Deployment boundary

The lazy chart chunk is 805.79 kB minified and 241.72 kB gzip. The dashboard already imports the chart component dynamically and uses the ApexCharts core entry point with selected plots and features. The warning remains relevant to first dashboard load. The library and warning threshold were preserved.

The [README](README.md) describes the static frontend, same-origin API rewrite, separate Express service and migration step. Verify the hosted configuration in staging before production. This report does not certify production readiness or authorize work on Milestone 5.
