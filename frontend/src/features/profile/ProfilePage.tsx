import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router-dom";
import { request } from "../auth/api";
import { useAuth } from "../auth/AuthProvider";
import { NotificationPreferences } from "../notifications/Notifications";
import { AvatarEditor } from "./AvatarEditor";

type ProfileFields = { name: string; preferredLanguage: string; preferredCurrency: string };

export default function ProfilePage() {
  const { t, i18n } = useTranslation();
  const { user, refresh } = useAuth();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === "#settings" || hash === "#preferences")
      document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);
  const [status, setStatus] = useState("");
  const {
    register,
    handleSubmit,
    reset,
    resetField,
    getFieldState,
    formState: { isSubmitting, dirtyFields, isDirty, errors },
  } = useForm<ProfileFields>({
    defaultValues: user
      ? {
          name: user.name,
          preferredLanguage: user.preferredLanguage,
          preferredCurrency: user.preferredCurrency,
        }
      : undefined,
  });
  useEffect(() => {
    if (!user) return;
    // A language refresh can arrive while a name or currency edit is in progress.
    // Reset only untouched controls so the draft and its dirty state survive together.
    for (const field of ["name", "preferredLanguage", "preferredCurrency"] as const) {
      if (!getFieldState(field).isDirty) resetField(field, { defaultValue: user[field] });
    }
  }, [user, getFieldState, resetField]);
  if (!user) return null;
  return (
    <section className="workspace profile-page">
      <h1>{t("profile.title")}</h1>
      <article>
        <AvatarEditor />
        <h2>{user.name}</h2>
        <p>{t(user.emailVerifiedAt ? "profile.verified" : "profile.unverified")}</p>
        {user.createdAt && (
          <p>
            {t("profile.joined")}{" "}
            <time dateTime={user.createdAt}>
              {new Date(user.createdAt).toLocaleDateString(i18n.language)}
            </time>
          </p>
        )}
        <form
          noValidate
          onChange={() => setStatus("")}
          onSubmit={handleSubmit(async ({ name, preferredLanguage, preferredCurrency }) => {
            setStatus("");
            try {
              await request(
                "/users/me",
                {
                  name: dirtyFields.name ? name : undefined,
                  preferredLanguage: dirtyFields.preferredLanguage ? preferredLanguage : undefined,
                  preferredCurrency: dirtyFields.preferredCurrency
                    ? preferredCurrency.toUpperCase()
                    : undefined,
                },
                "PATCH",
              );
              await refresh();
              reset({
                name: name.trim(),
                preferredLanguage,
                preferredCurrency: preferredCurrency.toUpperCase(),
              });
              setStatus("ledger.saved");
            } catch {
              setStatus("auth.error");
            }
          })}
        >
          <label>
            {t("ledger.name")}
            <input
              {...register("name", { validate: (value) => value.trim().length >= 2 })}
              minLength={2}
              maxLength={80}
              required
              autoComplete="name"
              placeholder={t("profile.fullName")}
            />
          </label>
          <label>
            {t("auth.email")}
            <input value={user.email} type="email" readOnly />
          </label>
          <h2 id="settings">{t("profile.settings")}</h2>
          <label>
            {t("profile.language")}
            <select {...register("preferredLanguage")}>
              <option value="en">English</option>
              <option value="hi">हिन्दी</option>
            </select>
          </label>
          <label>
            {t("finance.currency")}
            <input
              {...register("preferredCurrency", { pattern: /^[a-zA-Z]{3}$/, required: true })}
              required
              pattern="[A-Za-z]{3}"
              maxLength={3}
              placeholder="INR"
            />
          </label>
          {(errors.name || errors.preferredCurrency) && <p role="alert">{t("profile.invalid")}</p>}
          <button className="primary" disabled={isSubmitting || !isDirty}>
            {t(isSubmitting ? "auth.loading" : "ledger.save")}
          </button>
        </form>
        {status && <p role={status === "auth.error" ? "alert" : "status"}>{t(status)}</p>}
        <footer>
          <Link to="#preferences">{t("notifications.preferences")}</Link>
          <Link to="/account">{t("auth.profileTitle")}</Link>
        </footer>
      </article>
      <NotificationPreferences userId={user.id} />
    </section>
  );
}
