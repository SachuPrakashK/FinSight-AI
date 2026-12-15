# Milestone 4 UI refinement

Source-level changes: shared SVG brand and favicon, authentication branding, category sidebar navigation, removal of inactive notification icon, profile initials, keyboard focus, mobile drawer visibility, language control sizing, dashboard card sizing, explicit responsive transaction row placement, dialog scrolling and safe-area spacing, reduced motion.

No backend, database or financial rules changed. Budget and goal pages remain future milestone placeholders. The original milestone QA report applies to the original delivery, not this revision.

Verification: offline npm ci failed because cookie 1.1.1 was not cached. No build, lint, typecheck, browser or regression test is claimed for this revision. Run npm ci, npm run typecheck, npm run lint, npm run format:check, npm run test and npm run build before approval. Visually check every route and dialog at 360, 390, 430, 768, 1024 and 1440 px in all four languages; include keyboard navigation, long descriptions, large balances and mobile safe areas.
