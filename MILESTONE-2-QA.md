# Milestone 2 completion report

15 December 2026 · Local verification on Windows, Node 24, PostgreSQL 17 and Chromium.

## Findings and corrections

- Enrollment previously rejected an inactive second factor. Setup now requires reauthentication and stores a separate encrypted, session-bound secret for ten minutes. Only an authenticator code can activate it. Login and recovery have a separate challenge endpoint. Disabling clears keys and recovery codes.
- Google previously issued sessions directly. Both login methods now check the active user under a database lock. Challenge consumption, recovery consumption, audit logging and session creation commit together. Concurrent attempts produced one successful session. Verification and password reset tokens use conditional one-time updates.
- The API checks CSRF on authenticated writes, rejects unexpected browser origins, uses fixed redirects, avoids logging exception payloads and rejects deleted and deactivated users. Password reset and global logout invalidate outstanding challenges.
- Express configuration is separate from the auth and user modules. Seven lazy-loaded pages replace the combined AuthPages.tsx file. Form validation, shared controls, HTTP requests and session state have distinct responsibilities.
- English, Malayalam, Hindi and Tamil share translation keys. Validation and errors use localized codes. Browser detection, local storage, document language, database preferences and localized email were exercised. Recovery mode accepts ten alphanumeric hexadecimal characters instead of a six-digit numeric OTP.
- Demo transaction matching no longer uses the timestamp of each run.

## Verification evidence

| Check                                   | Result                                                                                                                 |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| npm ci                                  | Passed. npm warned about blocked lifecycle scripts. Explicit Prisma generation, Argon2 tests and Vite build succeeded. |
| Prisma validate and npm run db:generate | Passed                                                                                                                 |
| npm run db:deploy                       | Both migrations applied on fresh isolated PostgreSQL. Schema diff reported no difference.                              |
| npm run db:seed twice                   | Each run left 1 user, 1 preference, 2 accounts, 6 categories, 6 transactions and 4 languages.                          |
| npm run test                            | 36 passed, 0 failures, 0 skipped. 20 backend auth, 2 health and routing, 12 Chromium and 2 translation tests.          |
| npm run typecheck                       | Passed for all three workspaces                                                                                        |
| npm run lint                            | Passed frontend and backend                                                                                            |
| npm run format:check                    | Passed                                                                                                                 |
| npm run build                           | Passed shared, API and production frontend builds                                                                      |

Chromium checked all seven auth pages in all four languages at 360, 390, 430, 768 and 1440 pixels. No horizontal overflow was detected in the checked elements. Visual review of registration screenshots covered all four languages at 360 pixels and the three Indic scripts at 1440 pixels. Browser interactions were automated. The full-stack test registered a user, saved Tamil in PostgreSQL, enrolled TOTP, logged out, signed in with a recovery code and restored Tamil. Other UI tests used controlled API responses. The temporary database was stopped after verification.

## Release considerations

Live Google OAuth, SMTP delivery, Vercel routing, physical devices and non-Chromium browsers were outside local verification. Configure credentials, HTTPS and proxy routing as documented in README.md. Use shared rate limiting before horizontal scaling. Development email previews must stay private. No production database was used. The empty legacy migration directory was preserved outside the active folder after P3015. Its historical application elsewhere could not be established. The valid initial SQL and migration lock were retained. Milestone 3 was not started.

## Files added in this correction

- `backend/prisma/migrations/20261215000000_pending_mfa/migration.sql`
- `backend/src/auth/auth.routes.ts`
- `backend/src/auth/auth.validation.ts`
- `backend/src/auth/email.service.ts`
- `backend/src/auth/http.ts`
- `backend/src/auth/oauth.service.ts`
- `backend/src/auth/session.service.ts`
- `backend/src/auth/two-factor.service.ts`
- `backend/src/users/user.routes.ts`
- `backend/tests/auth.test.mjs`
- `frontend/src/features/auth/AccountSecurityPage.tsx`
- `frontend/src/features/auth/AuthForm.tsx`
- `frontend/src/features/auth/AuthLayout.tsx`
- `frontend/src/features/auth/ForgotPasswordPage.tsx`
- `frontend/src/features/auth/LoginPage.tsx`
- `frontend/src/features/auth/RegisterPage.tsx`
- `frontend/src/features/auth/ResetPasswordPage.tsx`
- `frontend/src/features/auth/TwoFactorPage.tsx`
- `frontend/src/features/auth/VerifyEmailPage.tsx`
- `frontend/src/features/auth/api.ts`
- `frontend/src/features/auth/validation.ts`
- `frontend/tests/auth.test.mjs`
- `MILESTONE-2-QA.md`

## Files modified or formatted

- `.env.example`
- `README.md`
- `backend/package.json`
- `backend/prisma/schema.prisma`
- `backend/prisma/seed.mjs`
- `backend/src/app.ts`
- `backend/src/config.ts`
- `backend/src/db.ts`
- `backend/src/security.ts`
- `frontend/index.html`
- `frontend/package.json`
- `frontend/postcss.config.js`
- `frontend/src/app/App.tsx`
- `frontend/src/components/layout/AppShell.tsx`
- `frontend/src/components/layout/LanguageSelect.tsx`
- `frontend/src/i18n/index.ts`
- `frontend/src/i18n/locales/en.json`
- `frontend/src/i18n/locales/hi.json`
- `frontend/src/i18n/locales/ml.json`
- `frontend/src/i18n/locales/ta.json`
- `frontend/src/styles.css`
- `frontend/tailwind.config.js`
- `frontend/vite.config.ts`
- `package-lock.json`
- `shared/src/index.ts`
- `frontend/src/features/auth/AuthProvider.tsx`

The former `frontend/src/features/auth/AuthPages.tsx` was retired. The archive also includes unchanged workspace configuration and source files.
