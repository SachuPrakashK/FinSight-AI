# Milestone 4.1.1 verification checkpoint

The shell, authentication, ledger forms, profile, private images and notification center now use English and Hindi. Shared form styles load independently of ledger navigation. The API validates language preferences and notification metadata and restricts action destinations.

- PASS — Prisma validation, generation and five clean migrations on PostgreSQL 17. An upgrade fixture converted both legacy preference columns to English. Checksums remained identical across 210 transactions and six accounts. Existing notification history survived. Two seed runs left 28 demo notifications.
- PASS — Production build, TypeScript, ESLint and two translation tests. The lazy ApexCharts bundle still produces a size warning at 805.79 kB before gzip.
- FAIL — The last full run passed 65 of 70 checks with no skips. Two tests still expected legacy email subjects and three browser tests reported narrow layouts. The assertions were updated and the mobile header now omits the breadcrumb below 401px.
- PASS — A focused Edge recheck with synthetic responses measured a 320px document at a 320px viewport on profile, notifications and transactions in both languages. This did not exercise populated transaction rows.
- BLOCKED — Docker was unavailable for a full rerun after the fixes. Earlier database tests covered private avatar replacement and removal, notification isolation, preference enforcement and deduplication.
- NOT TESTED — Final Firefox and WebKit coverage, physical mobile keyboards, full accessibility audit, live OAuth, Vercel staging and final release archive verification.

The [screenshots](qa/4.1.1/) show the earlier browser run, including authentication, charts, profile controls, financial forms and notification states. They predate the final header fix. The milestone remains open pending verification.
