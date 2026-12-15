import { useState } from "react";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { AuthLayout, CodeInput, PasswordInput } from "./AuthLayout";
import { AuthForm } from "./AuthForm";
import { codeForm, empty } from "./validation";
import { request } from "./api";
import { useAuth } from "./AuthProvider";
export function AccountSecurityPage() {
  const auth = useAuth();
  const { t } = useTranslation();
  const [qr, setQr] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const user = auth.user;
  if (!user) return null;
  const password = user.hasPassword
    ? z.string().min(1, "INVALID_CREDENTIALS")
    : z.string().optional();
  const passwordField = user.hasPassword ? <PasswordInput /> : <p>{t("auth.REAUTH_REQUIRED")}</p>;
  async function setup(data: { password?: string }) {
    const result = await request<{ qrCodeDataUrl: string }>("/auth/2fa/setup", data);
    setQr(result.qrCodeDataUrl);
  }
  async function enroll(data: { code: string }) {
    const result = await request<{ recoveryCodes: string[] }>("/auth/2fa/enroll", data);
    setCodes(result.recoveryCodes);
    setQr("");
    await auth.refresh();
  }
  async function disable(data: { password?: string; code: string }) {
    await request("/auth/2fa/disable", data);
    setCodes([]);
    await auth.refresh();
  }
  return (
    <AuthLayout title="profile" links={null}>
      <p>{user.email}</p>
      <p role="status">
        {t("auth.securityStatus")} · {t(user.twoFactorEnabled ? "auth.enabled" : "auth.disabled")}
      </p>
      {codes.length > 0 && (
        <div className="auth-message" role="status">
          <strong>{t("auth.recoveryCodes")}</strong>
          <p>{t("auth.saveRecoveryCodes")}</p>
          <code>{codes.join(" · ")}</code>
        </div>
      )}
      {!user.twoFactorEnabled && !qr && (
        <AuthForm schema={z.object({ password })} action="setupTwoFactor" submit={setup}>
          {passwordField}
        </AuthForm>
      )}
      {qr && (
        <div className="auth-setup">
          <p>{t("auth.setupInstructions")}</p>
          <img src={qr} alt={t("auth.qrCodeAlt")} />
          <AuthForm schema={codeForm} action="enableTwoFactor" submit={enroll}>
            <CodeInput />
          </AuthForm>
        </div>
      )}
      {user.twoFactorEnabled && (
        <AuthForm schema={codeForm.extend({ password })} action="disableTwoFactor" submit={disable}>
          {passwordField}
          <CodeInput />
        </AuthForm>
      )}
      <hr />
      <AuthForm schema={empty} action="logout" submit={() => auth.logout()} />
      <AuthForm schema={empty} action="logoutAll" submit={() => auth.logout(true)} />
    </AuthLayout>
  );
}
