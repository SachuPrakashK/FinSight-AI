import { GoogleButton } from "./GoogleButton";
import { useTranslation } from "react-i18next";
import { useFormContext } from "react-hook-form";
import { useState } from "react";
import { AuthLayout, PasswordInput, EmailInput } from "./AuthLayout";
import { AuthForm } from "./AuthForm";
import { registration } from "./validation";
import { request } from "./api";
function RegistrationFields() {
  const { register } = useFormContext();
  const { t } = useTranslation();
  return (
    <>
      <label>
        {t("auth.name")}
        <input autoComplete="name" placeholder={t("profile.fullName")} {...register("name")} />
      </label>
      <EmailInput />
      <PasswordInput newPassword />
      <PasswordInput name="confirmPassword" newPassword />
      <label className="auth-terms">
        <input type="checkbox" {...register("termsAccepted")} />
        {t("auth.terms")}
      </label>
    </>
  );
}
export function RegisterPage() {
  const { i18n, t } = useTranslation();
  const [preview, setPreview] = useState("");
  return (
    <AuthLayout title="register">
      <AuthForm
        schema={registration}
        action="registerAction"
        submit={async (data) => {
          const result = await request<{
            developmentEmailPreview?: string;
            verificationEmailSent: boolean;
          }>("/auth/register", { ...data, language: i18n.resolvedLanguage });
          setPreview(result.developmentEmailPreview ?? "");
          return result.verificationEmailSent ? "registerSuccess" : "created";
        }}
      >
        <RegistrationFields />
      </AuthForm>
      <GoogleButton />
      {preview && <a href={preview}>{t("auth.verifyAction")}</a>}
    </AuthLayout>
  );
}
