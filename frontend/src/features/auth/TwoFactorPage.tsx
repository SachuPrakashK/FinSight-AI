import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AuthLayout, CodeInput } from "./AuthLayout";
import { AuthForm } from "./AuthForm";
import { codeForm, recoveryForm } from "./validation";
import { request } from "./api";
import { useAuth } from "./AuthProvider";
export function TwoFactorPage() {
  const [params, setParams] = useSearchParams();
  const [recovery, setRecovery] = useState(params.get("recovery") === "1");
  const { t } = useTranslation();
  const navigate = useNavigate();
  const auth = useAuth();
  return (
    <AuthLayout title="mfa">
      <AuthForm
        key={String(recovery)}
        schema={recovery ? recoveryForm : codeForm}
        action="loginAction"
        submit={async (data) => {
          await request("/auth/2fa/verify", data);
          await auth.refresh();
          navigate("/", { replace: true });
        }}
      >
        <CodeInput recovery={recovery} />
      </AuthForm>
      <button
        className="auth-secondary"
        onClick={() => {
          const nextRecovery = !recovery;
          setRecovery(nextRecovery);
          void setParams(nextRecovery ? { recovery: "1" } : {});
        }}
      >
        {t(recovery ? "auth.otp" : "auth.useRecovery")}
      </button>
    </AuthLayout>
  );
}
