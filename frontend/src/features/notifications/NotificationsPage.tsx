import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthProvider";
import { NotificationFeed } from "./Notifications";
export default function NotificationsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (!user) return null;
  return (
    <section className="workspace notification-center">
      <h1>{t("notifications.title")}</h1>
      <Link to="/profile#preferences">{t("notifications.preferences")}</Link>
      <NotificationFeed userId={user.id} />
    </section>
  );
}
