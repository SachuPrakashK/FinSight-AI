import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AuthProvider, useAuth } from "../features/auth/AuthProvider";
import { AppShell } from "../components/layout/AppShell";
import { DashboardPage } from "../features/dashboard/DashboardPage";
import { FoundationPage } from "../features/foundation/FoundationPage";

const Ledger = lazy(() => import("../features/ledger/Ledger"));
const ProfilePage = lazy(() => import("../features/profile/ProfilePage"));
const NotificationsPage = lazy(() => import("../features/notifications/NotificationsPage"));
const LoginPage = lazy(async () => ({
  default: (await import("../features/auth/LoginPage")).LoginPage,
}));
const RegisterPage = lazy(async () => ({
  default: (await import("../features/auth/RegisterPage")).RegisterPage,
}));
const ForgotPasswordPage = lazy(async () => ({
  default: (await import("../features/auth/ForgotPasswordPage")).ForgotPasswordPage,
}));
const ResetPasswordPage = lazy(async () => ({
  default: (await import("../features/auth/ResetPasswordPage")).ResetPasswordPage,
}));
const VerifyEmailPage = lazy(async () => ({
  default: (await import("../features/auth/VerifyEmailPage")).VerifyEmailPage,
}));
const AccountSecurityPage = lazy(async () => ({
  default: (await import("../features/auth/AccountSecurityPage")).AccountSecurityPage,
}));
const TwoFactorPage = lazy(async () => ({
  default: (await import("../features/auth/TwoFactorPage")).TwoFactorPage,
}));

function ProtectedApp() {
  const { t } = useTranslation();
  const auth = useAuth();
  const location = useLocation();
  if (!auth.ready)
    return (
      <main className="auth-screen" aria-live="polite">
        {t("auth.loading")}
      </main>
    );
  if (!auth.user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <Routes>
      <Route path="/login" element={<Navigate to="/" replace />} />
      <Route path="/account" element={<AccountSecurityPage />} />
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/transactions" element={<Ledger section="transactions" />} />
        <Route path="/accounts" element={<Ledger section="accounts" />} />
        <Route path="/categories" element={<Ledger section="categories" />} />
        <Route path="/budgets" element={<FoundationPage titleKey="nav.budgets" />} />
        <Route path="/goals" element={<FoundationPage titleKey="nav.goals" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  const { t } = useTranslation();
  return (
    <AuthProvider>
      <Suspense fallback={<main className="auth-screen">{t("auth.loading")}</main>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/two-factor" element={<TwoFactorPage />} />
          <Route path="/*" element={<ProtectedApp />} />
        </Routes>
      </Suspense>
    </AuthProvider>
  );
}
