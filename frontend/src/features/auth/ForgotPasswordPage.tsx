import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AuthLayout, EmailInput } from "./AuthLayout";
import { AuthForm } from "./AuthForm";
import { emailForm } from "./validation";
import { request } from "./api";
export function ForgotPasswordPage() {
  const [preview, setPreview] = useState("");
  const { t } = useTranslation();
  return (
    <AuthLayout title="forgot">
      <AuthForm
        schema={emailForm}
        action="forgotAction"
        submit={async (data) => {
          const result = await request<{ developmentEmailPreview?: string }>(
            "/auth/forgot-password",
            data,
          );
          setPreview(result.developmentEmailPreview ?? "");
          return "forgotSuccess";
        }}
      >
        <EmailInput />
      </AuthForm>
      {preview && <a href={preview}>{t("auth.resetTitle")}</a>}
    </AuthLayout>
  );
}
