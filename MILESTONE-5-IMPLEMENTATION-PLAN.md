# Milestone 5 implementation plan

1. Verify the approved 190-file release, preserve existing changes and isolate tests from developer data. Review migrations, ledger, dashboard, session and notification dependencies.
2. Add budgets with effective-dated revisions and savings goals with append-only corrections. Use scoped foreign keys, four-decimal amounts, per-user locking and retry keys.
3. Aggregate expenses, split shares, refund-date credits and transfer fees in local calendar periods. Replay unused positive balances by month, with no carry across an archive. Show overlapping scopes separately.
4. Derive progress from virtual allocations, reject excess withdrawals, estimate completion from recorded rates and count inclusive calendar months for required contributions. Keep the ledger unchanged.
5. Deliver bilingual, responsive overview, forms and detail routes with chart data, accessible controls, dashboard summaries and preference-aware reminders.
6. Check clean installation and upgrade, repeat seeds, real browser flows, security, build and full regression suite. Ship source, QA evidence and a checked archive. Record any unverified criteria separately.
