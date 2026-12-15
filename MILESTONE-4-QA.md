# FinSight AI · Milestone 4 verification

## Scope

This release adds manual account, category, tag and transaction management to the authenticated application. Dashboard links open the ledger. Desktop rows become compact cards on narrow screens. The action button opens transaction details, including duplication, linked refunds, receipt access and soft deletion. The deleted filter offers restoration. The account history link scopes both sides of transfers. Account cards separate active and archived accounts. Balances and totals remain in their original currencies.

## Data and ledger

Migration `20261215120000_ledger` extends accounts, categories and transactions. It adds Tag, LedgerRequest and Receipt, foreign keys, a fee and distinct-account check, indexes for list queries and linkage, and a translation-key backfill. Split allocations are JSON arrays and tag IDs are PostgreSQL arrays. The service validates those references against the session owner. Categories support one parent level. Renaming a default category makes its name custom. Archiving retains historical links.

Each mutation takes a PostgreSQL row lock on the owner before reading and posting. Prisma Decimal calculations use four fractional places for storage. Reversals, replacement postings, audit events and idempotency records share the same transaction. Replaying the same key returns the prior result. Reusing it for a different request conflicts. A separate receipt upload can fail after a successful ledger save. The form reports that state and directs the user to edit the saved transaction.

- Income and positive adjustments credit the source. Expenses and negative adjustments debit it. Adjustments are excluded from income and expenditure. Enter debt as a negative opening amount. Cards and loans typically represent liabilities. Totals classify actual positive balances as assets and negative balances as liabilities, including overpayments and overdrafts.
- One transfer row links source to destination. The source pays principal and fee, the destination receives principal. Both must be active, distinct and in the same currency. Only the fee enters expenditure, attributed to the source. No exchange rates are assumed.
- A split debits the parent once. At least two positive allocations must sum exactly to that amount. The dashboard expands only the allocations in expense reports.
- Refunds credit the account and reduce expenditure in the refund period, increasing net savings. Linked refunds inherit the expense category, require the same account, and collectively cannot exceed the original ordinary expense. Remove active linked refunds before editing or deleting the original. Unlinked refunds cannot be capped against an original. Negative category totals use a signed list in place of a donut.
- Archived accounts retain activity in historical reports but are excluded from current balances. Restore accounts and archived references before reposting. Currency changes require zero balances and no history, including deleted rows and incoming transfers. Period balance movement is suppressed where net savings alone cannot reliably explain it.

## API

Routes below use the `/api/v1` prefix. Authenticated writes use JSON, a session cookie and the matching CSRF cookie and header. The UI sends an Idempotency-Key for ledger writes. Import commits require one.

| Route                                     | Operations                                                      |
| ----------------------------------------- | --------------------------------------------------------------- |
| /accounts                                 | GET list, POST create                                           |
| /accounts/:id                             | GET details, PATCH metadata or isActive                         |
| /ledger/catalog                           | GET accounts, positions by currency, categories, usage and tags |
| /ledger/categories and /ledger/tags       | POST create or update by id, including archive or restore       |
| /ledger/transactions                      | GET paged history and POST a posting of any supported type      |
| /ledger/transactions/:id                  | GET details, PATCH full replacement, DELETE soft removal        |
| /ledger/transactions/:id/restore          | POST restore                                                    |
| /ledger/bulk                              | POST ids with categoryId, tag or remove                         |
| /ledger/import                            | POST preview or atomic commit                                   |
| /ledger/receipts and /ledger/receipts/:id | POST upload, GET private content, DELETE attachment             |
| /dashboard                                | GET updated period aggregates and active balances               |

List parameters include page (20 rows), sort, order, start, end, q, type, accountId, categoryId, currency, min, max, merchant, tag, payment and deleted=yes. Search waits 300 ms. Export uses the authenticated list endpoint. Query keys include the user and successful writes invalidate financial queries.

## File workflows

Import comma-delimited UTF-8 CSV files up to 500,000 bytes, 50 columns and 200 data rows. Download the sample, choose one account and map date, description, positive amount, currency and type (income or expense). Dates use YYYY-MM-DD or DD/MM/YYYY. An optional category column matches a name or localized label. A fallback category covers blanks. External IDs are optional. The preview identifies row problems. Account, local calendar day, amount, currency and type define possible duplicates. Matching normalized descriptions or matching account-scoped external identifiers indicate exact duplicates. Exact duplicates block the batch. Possible duplicates require explicit confirmation. Commit repeats detection and imports all rows or none. Export supports all live rows, the current filter or selected rows on one page. Formula-leading cells are escaped. Large exports use browser memory and multiple requests without a snapshot across pages.

Private JPEG, PNG, WebP and PDF bytes up to 700,000 bytes per file are stored in PostgreSQL. No public bucket, disk or separate credentials are needed. The server checks signatures and structural markers. Reads require an owned live transaction. Soft deletion hides attachments until restoration. Explicit receipt deletion removes bytes, and physical transaction deletion cascades. Uploads are never staged independently. Before production, add malware scanning, storage quotas, retention rules for deleted rows and replay records, and encrypted backup controls. Signature checks alone cannot establish that a document is safe. External storage, live bank connectivity, OCR, email delivery and third-party OAuth providers were not verified here.

## Verification

A disposable PostgreSQL 17 instance was migrated and seeded at Milestone 3 before deploying the ledger migration. The existing 192 transactions were preserved. Two upgraded seed runs at 2026-12-15 produced a deterministic fixture of 210 entries, including eight transfers, five splits and five partial refunds, with ten tags, six accounts and 26 categories. One account and one category are archived. The seed refuses unrelated email owners. Automated SQL reconciliation found zero mismatches across all six freshly seeded accounts.

The focused PostgreSQL run passed 20 tests including cross-owner access, CSRF, concurrent postings and replay, rollback after reversing a transfer, bulk deletion, restoration, fee reporting, splits, archive history, partial refunds, private receipts and import validation. A separate account opened at 500 and ended at 298.01 after importing 200 expenses. The local HTTP import took 178 ms and the tenth sorted page took 86 ms in one run. These measurements do not predict production latency.

### Final run on 15 December 2026

- Installation, Prisma client generation, migration deployment and repeated seeding succeeded. Prisma migration status reported three applied migrations. Schema comparison found no drift. Local migration commit `83b47c7` includes the two existing baseline migrations and the new ledger migration.
- `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test` and `npm run build` passed. The final suite passed **70 of 70** in 219.7 seconds with zero failures or skips. The final 200-row import and page fetch measured 144 ms and 50 ms. Vite warned about the existing lazy chart chunk at 805.79 kB minified (241.72 kB gzip). The separate ledger chunk measured 49.90 kB (17.22 kB gzip).
- Chromium exercised real sessions, dashboard loading, failure and retry, sign-out cache isolation, account and category creation, transaction creation and editing, search, pagination, CSV formula escaping, invalid row preview and confirmed import. Transfer, split and refund controls were checked in the browser and their financial effects tested through the API.
- The dashboard and transaction list were checked at 360, 390, 430, 768, 1024 and 1440 CSS pixels in English, Malayalam, Hindi and Tamil. Locale keys and nonempty text matched. The width matrix did not cover every dialog or native mobile browser. The tests verify dashboard calculations after writes and query refresh on sign-in. They do not independently time dashboard cache invalidation after every mutation.
- Verification used only the isolated database. Apply the migration to any existing development installation before using the new routes. The ZIP contains the complete working tree source for this milestone, including changes outside the database commit.
