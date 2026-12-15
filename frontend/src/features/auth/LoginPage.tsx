import { Link, useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AuthLayout, PasswordInput, EmailInput, AuthError } from "./AuthLayout";
import { AuthForm } from "./AuthForm";
import { credentials } from "./validation";
import { useAuth } from "./AuthProvider";
import { request, API } from "./api";
export function LoginPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const auth = useAuth();
  const [params] = useSearchParams();
  const from = useLocation().state?.from;
  const error = params.get("error");
  const oauthErrors = new Map([
    ["cancelled", "cancelled"],
    ["google_account_link", "google_account_link"],
    ["limited", "RATE_LIMITED"],
  ]);
  const links = (
    <>
      <Link to="/forgot-password">{t("auth.forgotLink")}</Link>
      <Link to="/verify-email">{t("auth.verifyTitle")}</Link>
      <span>
        {t("auth.noAccount")} <Link to="/register">{t("auth.registerLink")}</Link>
      </span>
    </>
  );
  async function login(data: { email: string; password: string }) {
    const result = await request<{ requiresTwoFactor?: boolean }>("/auth/login", data);
    if (result.requiresTwoFactor) {
      navigate("/two-factor");
      return;
    }
    await auth.refresh();
    navigate(typeof from === "string" && /^\/[a-z]*$/.test(from) ? from : "/", { replace: true });
  }
  return (
    <AuthLayout title="login" links={links}>
      {error && <AuthError code={oauthErrors.get(error) ?? "googleError"} />}
      <AuthForm schema={credentials} action="loginAction" submit={login}>
        <EmailInput />
        <PasswordInput />
      </AuthForm>
      <a
        className="google-signin"
        href={
          API + "/api/v1/auth/google?language=" + encodeURIComponent(i18n.resolvedLanguage ?? "en")
        }
      >
        {t("auth.google")}
      </a>
    </AuthLayout>
  );
}
