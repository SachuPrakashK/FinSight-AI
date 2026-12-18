import { useRef, useEffect, useState } from "react";
import { Camera, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { request } from "../auth/api";
import { useAuth } from "../auth/AuthProvider";
import { Avatar } from "./Avatar";

export function AvatarEditor() {
  const { t } = useTranslation();
  const { user, refresh } = useAuth();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  if (!user) return null;
  function cancel() {
    setFile(undefined);
    setPreview(undefined);
  }
  async function save(remove = false) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      if (remove) {
        await request("/users/avatar", {}, "DELETE");
      } else if (file) {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        await request("/users/avatar", { base64 });
      }
      cancel();
      await refresh();
      setSaved(true);
    } catch (reason) {
      setError(
        reason instanceof Error && reason.message === "INVALID_FILE"
          ? "ledger.INVALID_FILE"
          : "auth.error",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="avatar-editor">
      <Avatar user={user} preview={preview} />
      <label className="photo-picker">
        <span>
          <Camera aria-hidden="true" size={18} />
          {t(user.avatarUrl ? "profile.replace" : "profile.upload")}
        </span>
        <input
          type="file"
          aria-describedby="photo-help"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (!selected) return;
            if (
              selected.size > 630000 ||
              !["image/jpeg", "image/png", "image/webp"].includes(selected.type)
            ) {
              cancel();
              setSaved(false);
              setError("ledger.INVALID_FILE");
              return;
            }
            setError("");
            setSaved(false);
            setFile(selected);
          }}
        />
      </label>
      <small id="photo-help">{t("profile.formats")}</small>
      <footer>
        {file && (
          <>
            <button disabled={busy} onClick={() => void save()}>
              {t("ledger.save")}
            </button>
            <button disabled={busy} onClick={cancel}>
              {t("ledger.close")}
            </button>
          </>
        )}
        {user.avatarUrl && (
          <button disabled={busy} onClick={() => dialog.current?.showModal()}>
            <Trash2 size={18} />
            {t("ledger.delete")}
          </button>
        )}
      </footer>
      {busy && <p role="status">{t("auth.loading")}</p>}
      <dialog ref={dialog} aria-labelledby="confirm-photo">
        <h2 id="confirm-photo">{t("profile.confirm")}</h2>
        <footer>
          <button onClick={() => dialog.current?.close()}>{t("profile.cancel")}</button>
          <button
            onClick={() => {
              dialog.current?.close();
              void save(true);
            }}
          >
            {t("ledger.delete")}
          </button>
        </footer>
      </dialog>
      {saved && <p role="status">{t("ledger.saved")}</p>}
      {error && <p role="alert">{t(error)}</p>}
    </div>
  );
}
