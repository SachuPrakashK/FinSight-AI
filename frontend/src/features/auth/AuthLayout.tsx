import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff, LogOut } from "lucide-react";
import { useFormContext } from "react-hook-form";
import { LanguageSelect } from "../../components/layout/LanguageSelect";
export function AuthLayout({
  title,
  children,
  links,
}: {
  title: string;
  children: ReactNode;
  links?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <main className="auth-screen">
      <section className="auth-card">
        <LanguageSelect />
        <Link className="auth-brand" to="/">
          <img className="brand-mark" src="/favicon.svg" alt="" />
          FinSight <span>AI</span>
        </Link>
        <h1>{t("auth." + title + "Title")}</h1>
        <p className="auth-description">{t("auth." + title + "Subtitle")}</p>
        {children}
        <div className="auth-links">
          {links === undefined ? <Link to="/login">{t("auth.loginLink")}</Link> : links}
        </div>
      </section>
    </main>
  );
}
export function AuthError({ code }: { code?: string }) {
  const { t } = useTranslation();
  return code ? (
    <p role="alert" className="auth-message auth-error">
      {t("auth." + code, { defaultValue: t("auth.error") })}
    </p>
  ) : null;
}
export function AuthSubmitButton({ label }: { label: string }) {
  const { t } = useTranslation();
  const {
    formState: { isSubmitting },
  } = useFormContext();
  return (
    <button
      className={label.startsWith("logout") ? "auth-submit signout" : "auth-submit"}
      disabled={isSubmitting}
    >
      {label.startsWith("logout") && <LogOut size={16} />}
      {t("auth." + (isSubmitting ? "loading" : label))}
    </button>
  );
}
export function PasswordInput({
  name = "password",
  newPassword = false,
}: {
  name?: string;
  newPassword?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const { register } = useFormContext();
  const { t } = useTranslation();
  return (
    <label>
      {t("auth." + name)}
      <span className="auth-input-wrap">
        <input
          {...register(name)}
          type={visible ? "text" : "password"}
          placeholder={t(
            "placeholders." +
              (name === "confirmPassword" ? name : newPassword ? "newPassword" : "password"),
          )}
          autoComplete={newPassword ? "new-password" : "current-password"}
        />
        <button
          type="button"
          className="password-toggle"
          aria-pressed={visible}
          aria-label={t(visible ? "auth.hidePassword" : "auth.showPassword")}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </span>
    </label>
  );
}
export function EmailInput() {
  const { register } = useFormContext();
  const { t } = useTranslation();
  return (
    <label>
      {t("auth.email")}
      <input
        {...register("email")}
        type="email"
        autoComplete="email"
        placeholder={t("placeholders.email")}
      />
    </label>
  );
}
export function CodeInput({ recovery = false }: { recovery?: boolean }) {
  const { register } = useFormContext();
  const { t } = useTranslation();
  return (
    <label>
      {t(recovery ? "auth.recovery" : "auth.otp")}
      <input
        key={String(recovery)}
        {...register("code")}
        autoComplete="one-time-code"
        placeholder={t(recovery ? "placeholders.recovery" : "placeholders.otp")}
        inputMode={recovery ? "text" : "numeric"}
        maxLength={recovery ? 10 : 6}
      />
    </label>
  );
}
