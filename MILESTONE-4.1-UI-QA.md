# Milestone 4.1 profile and notification refinement

The implementation adds a profile page, a private avatar API, notification history,
preferences and a notification bell. Notification copy is localized at render time.
Registration, email verification, password reset, MFA changes, account creation
and CSV import generate in-app events. Demo notifications are scoped to the
deterministic demo user.

The migration adds indexed notification records, an event uniqueness constraint
and a bounded avatar table. The avatar endpoint decodes supplied image bytes
and stores a resized WebP without original metadata. Existing sessions and CSRF
middleware protect the routes. Storage uses PostgreSQL.

The authentication layout uses a local SVG illustration and keeps form labels
visible. Google OAuth continues to use the existing endpoint.

All four migrations applied to a clean PostgreSQL 17 database. The demo seed
ran twice. The backend additions cover notification ownership, read and archive
actions, preference enforcement, idempotent account creation, avatar replacement
and deletion, invalid file rejection and CSRF.

TypeScript, ESLint, Prettier and the frontend production build passed. The
root build and test scripts attempted to replace a Prisma DLL held open by
another process. Backend TypeScript compiled separately and the test files ran
directly with the generated client. That run passed 71 of 73 checks, including
the new backend tests. It found a dialog selector conflict and a timing issue
in the new profile browser test. The notification dialog now mounts on demand.
After that correction, the Chromium dashboard and profile suite passed all
13 tests. The profile test checked persistence after reload, sidebar name
synchronization, notification delivery, Escape dismissal and document width
at nine viewport sizes. The complete suite was not repeated as a single run
after the dialog correction.

The earlier UI QA report covers the previous refinement. Its browser screenshots
do not cover these new features. The requested visual review across every form,
locale and browser remains open. The current profile navigation uses direct links
instead of a profile menu. Notification records use predefined event keys and
categories. Custom message metadata, priorities and action links remain open.
