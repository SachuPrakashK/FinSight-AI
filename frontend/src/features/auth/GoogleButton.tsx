import { useState } from "react";
import { useTranslation } from "react-i18next";
import { API } from "./api";
export function GoogleButton() {
  const { t, i18n } = useTranslation();
  const [pending, setPending] = useState(false);
  return (
    <a
      aria-disabled={pending}
      onClick={(event) => (pending ? event.preventDefault() : setPending(true))}
      className="google-signin"
      href={
        API + "/api/v1/auth/google?language=" + encodeURIComponent(i18n.resolvedLanguage ?? "en")
      }
    >
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
        <path
          fill="#4285F4"
          d="M43.6 24.5c0-1.4-.1-2.8-.4-4H24v7.6h11c-.5 2.4-1.9 4.4-4 5.8v5h6.6c3.9-3.6 6-8.8 6-14.4z"
        />
        <path
          fill="#34A853"
          d="M24 44c5.5 0 10.2-1.8 13.6-5.1l-6.6-5c-1.8 1.2-4.1 1.9-7 1.9-5.4 0-9.9-3.6-11.6-8.5H5.6v5.2C9 39.3 16 44 24 44z"
        />
        <path fill="#FBBC05" d="M12.4 27.3a12 12 0 0 1 0-6.6v-5.2H5.6a20 20 0 0 0 0 17z" />
        <path
          fill="#EA4335"
          d="M24 12.2c3 0 5.7 1 7.8 3.1l5.9-5.9A19.7 19.7 0 0 0 24 4C16 4 9 8.7 5.6 15.5l6.8 5.2C14.1 15.8 18.6 12.2 24 12.2z"
        />
      </svg>
      {t(pending ? "auth.loading" : "auth.google")}
    </a>
  );
}
