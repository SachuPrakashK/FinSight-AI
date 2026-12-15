import { useTranslation } from "react-i18next";
import { useAuth } from "../../features/auth/AuthProvider";
import { request } from "../../features/auth/api";
import { useState } from "react";
const languages = [
  { code: "en", label: "English" },
  { code: "ml", label: "മലയാളം" },
  { code: "hi", label: "हिन्दी" },
  { code: "ta", label: "தமிழ்" },
];

export function LanguageSelect() {
  const { i18n, t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { user, refresh } = useAuth();
  const currentLanguage = i18n.resolvedLanguage?.split("-")[0] ?? "en";

  return (
    <label className="language-control">
      <span className="sr-only">{t("common.language")}</span>
      <select
        aria-label={t("common.language")}
        disabled={busy}
        value={currentLanguage}
        onChange={async (event) => {
          const language = event.target.value;
          setBusy(true);
          setFailed(false);
          try {
            if (user) {
              await request("/users/preferences", { language }, "PATCH");
              await refresh();
            }
            await i18n.changeLanguage(language);
          } catch {
            setFailed(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        {languages.map((language) => (
          <option key={language.code} value={language.code}>
            {language.label}
          </option>
        ))}
      </select>
      {failed && <span role="alert">{t("auth.error")}</span>}
    </label>
  );
}
