import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Target,
  ChartPie,
  UserRound,
  Bell,
  ShieldCheck,
  Wallet,
  ArrowLeftRight,
  Info,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { request } from "../auth/api";

const icons = {
  budgets: ChartPie,
  goals: Target,
  profile: UserRound,
  security: ShieldCheck,
  accounts: Wallet,
  transactions: ArrowLeftRight,
  system: Info,
};
type Category = keyof typeof icons;
type Item = {
  id: string;
  event: string;
  priority: string;
  action: string | null;
  metadata: { planName?: string; currency?: string; amount?: string; accountName?: string };
  category: Category;
  createdAt: string;
  readAt: string | null;
  archivedAt: string | null;
};
type Preferences = Record<Exclude<Category, "security">, boolean>;
const eventNames = [
  "budgetCreated",
  "budgetNear",
  "budgetFull",
  "budgetOver",
  "budgetEnding",
  "budgetCarry",
  "budgetEnded",
  "goalCreated",
  "goalDeposit",
  "goalWithdrawal",
  "goal25",
  "goal50",
  "goal75",
  "goalDone",
  "goalSoon",
  "goalLate",
  "goalReminder",
  "accountCreated",
  "csvImported",
  "photoUpdated",
  "photoRemoved",
  "preferencesUpdated",
  "profileUpdated",
  "registered",
  "emailVerified",
  "passwordReset",
  "mfaEnabled",
  "mfaDisabled",
];

export function NotificationBell({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  const unread = useQuery({
    queryKey: ["notifications", userId, "count"],
    queryFn: () => request<{ count: number }>("/notifications/unread-count"),
    refetchInterval: 60_000,
    refetchOnWindowFocus: "always",
  });
  return (
    <>
      <button
        className="icon-button notification-trigger"
        aria-label={
          t("notifications.title") +
          " · " +
          (unread.data?.count ?? 0) +
          " " +
          t("notifications.unread")
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen(true);
          void unread.refetch();
        }}
      >
        <Bell size={20} />
        {unread.isError && (
          <span role="alert" className="sr-only">
            {t("auth.error")}
          </span>
        )}
        {Boolean(unread.data?.count) && (
          <span className="notification-badge">
            {(unread.data?.count ?? 0) > 99 ? "99+" : unread.data?.count}
          </span>
        )}
      </button>
      {open && (
        <dialog
          className="notification-panel workspace"
          ref={dialog}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              const r = e.currentTarget.getBoundingClientRect();
              if (
                e.clientX < r.left ||
                e.clientX > r.right ||
                e.clientY < r.top ||
                e.clientY > r.bottom
              )
                e.currentTarget.close();
            }
          }}
          aria-label={t("notifications.title")}
          onClose={() => setOpen(false)}
        >
          {open && (
            <>
              <header>
                <h2>
                  {t("notifications.title")} ({unread.data?.count ?? 0})
                </h2>
                <button onClick={() => dialog.current?.close()}>{t("ledger.close")}</button>
              </header>
              <div
                className="notification-scroll"
                role="region"
                aria-label={t("notifications.all")}
                tabIndex={0}
              >
                <NotificationFeed userId={userId} compact dismiss={() => dialog.current?.close()} />
              </div>
              <footer>
                <Link to="/profile#preferences" onClick={() => dialog.current?.close()}>
                  {t("notifications.preferences")}
                </Link>
                <Link to="/notifications" onClick={() => dialog.current?.close()}>
                  {t("notifications.all")}
                </Link>
              </footer>
            </>
          )}
        </dialog>
      )}
    </>
  );
}

export function NotificationFeed({
  userId,
  compact = false,
  dismiss,
}: {
  userId: string;
  compact?: boolean;
  dismiss?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const cache = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const params = new URLSearchParams({ page: String(page), status });
  if (priority) params.set("priority", priority);
  if (category) params.set("category", category);
  if (search.trim()) {
    params.set("search", search.trim());
    params.set(
      "events",
      eventNames
        .filter((event) =>
          (t("notifications." + event) + " " + t("details." + event))
            .toLocaleLowerCase()
            .includes(search.trim().toLocaleLowerCase()),
        )
        .join(","),
    );
  }
  const feed = useQuery({
    queryKey: ["notifications", userId, "feed", params.toString()],
    queryFn: () => request<{ items: Item[]; total: number }>("/notifications?" + params),
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });
  useEffect(() => {
    if (feed.data && page > 1 && !feed.data.items.length)
      setPage(Math.max(1, Math.ceil(feed.data.total / 20)));
  }, [feed.data, page]);
  const update = useMutation({
    mutationFn: ({ id, action }: { id?: string; action?: string }) =>
      id
        ? request("/notifications/" + id, { action }, "PATCH")
        : request("/notifications/read-all", {}),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["notifications", userId] }),
  });
  return (
    <>
      {!compact && (
        <footer>
          <input
            type="search"
            maxLength={150}
            aria-label={t("notifications.search")}
            placeholder={t("notifications.search")}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
          <select
            aria-label={t("notifications.category")}
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="">{t("notifications.category")}</option>
            {Object.keys(icons).map((key) => (
              <option key={key} value={key}>
                {t("notifications." + key)}
              </option>
            ))}
          </select>
          <select
            aria-label={t("notifications.priority")}
            value={priority}
            onChange={(e) => {
              setPriority(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t("notifications.priority")}</option>
            {["LOW", "NORMAL", "HIGH", "URGENT"].map((key) => (
              <option key={key} value={key}>
                {t("notifications." + key)}
              </option>
            ))}
          </select>
          <select
            aria-label={t("notifications.status")}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            {["all", "read", "unread", "archived"].map((key) => (
              <option key={key} value={key}>
                {t("notifications." + key)}
              </option>
            ))}
          </select>
        </footer>
      )}
      <button disabled={update.isPending} onClick={() => update.mutate({})}>
        {t("notifications.readAll")}
      </button>
      {feed.isPending && (
        <p className="notification-loading" role="status">
          {t("auth.loading")}
        </p>
      )}
      {feed.isError && <button onClick={() => void feed.refetch()}>{t("finance.retry")}</button>}
      {update.isError && <p role="alert">{t("auth.error")}</p>}
      {feed.data?.items.length === 0 && (
        <p className="notification-empty" role="status">
          <Bell aria-hidden="true" /> {t("notifications.empty")}
        </p>
      )}
      {feed.data?.items.slice(0, compact ? 5 : 20).map((item) => {
        const Icon = icons[item.category] ?? Info;
        return (
          <article key={item.id} className="notification-item" data-unread={!item.readAt}>
            <Icon aria-hidden="true" /> <strong>{t("notifications." + item.event)}</strong>
            <p>
              {item.metadata.planName
                ? t("details." + item.event, {
                    name: item.metadata.planName,
                    amount: new Intl.NumberFormat(i18n.language, {
                      style: "currency",
                      currency: item.metadata.currency ?? "INR",
                      maximumFractionDigits: 4,
                    }).format(Number(item.metadata.amount)),
                  })
                : item.event === "accountCreated" && item.metadata.accountName
                  ? t("details.namedAccount", { name: item.metadata.accountName })
                  : t("details." + item.event)}
            </p>
            <small>
              {t("notifications." + item.category)} · {t("notifications." + item.priority)}
            </small>
            <p>
              <time dateTime={item.createdAt}>
                {new Date(item.createdAt).toLocaleString(i18n.language)}
              </time>{" "}
              · {t(item.readAt ? "notifications.read" : "notifications.unread")}
            </p>
            {item.action &&
              (["/profile", "/account", "/transactions", "/accounts"].includes(item.action) ||
                /^\/(budgets|goals)\/[a-zA-Z0-9_-]{1,100}$/.test(item.action)) && (
                <Link to={item.action} onClick={dismiss}>
                  {t("actions." + item.action.split("/")[1])}
                </Link>
              )}
            {!item.archivedAt && (
              <button
                disabled={update.isPending}
                onClick={() =>
                  update.mutate({ id: item.id, action: item.readAt ? "unread" : "read" })
                }
              >
                {t(item.readAt ? "notifications.markUnread" : "notifications.markRead")}
              </button>
            )}
            {!compact && (
              <button
                disabled={update.isPending}
                onClick={() =>
                  update.mutate({ id: item.id, action: item.archivedAt ? "restore" : "archive" })
                }
              >
                {t(item.archivedAt ? "ledger.restore" : "ledger.archive")}
              </button>
            )}
          </article>
        );
      })}
      {!compact && (
        <footer>
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t("finance.prior")}
          </button>
          <button disabled={page * 20 >= (feed.data?.total ?? 0)} onClick={() => setPage(page + 1)}>
            {t("finance.next")}
          </button>
        </footer>
      )}
    </>
  );
}

export function NotificationPreferences({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const queryKey = ["notifications", userId, "preferences"];
  const query = useQuery({
    queryKey,
    queryFn: () => request<Preferences>("/notifications/preferences"),
  });
  const save = useMutation({
    mutationFn: (body: Preferences) =>
      request<Preferences>("/notifications/preferences", body, "PATCH"),
    onSuccess: (data) => cache.setQueryData(queryKey, data),
  });
  return (
    <article id="preferences">
      <h2>{t("notifications.preferences")}</h2>
      <p>{t("notifications.required")}</p>
      {query.isPending && <p role="status">{t("auth.loading")}</p>}
      {query.isError && <button onClick={() => void query.refetch()}>{t("finance.retry")}</button>}
      {query.data &&
        (["profile", "accounts", "transactions", "system", "budgets", "goals"] as const).map(
          (category) => (
            <label key={category}>
              <input
                type="checkbox"
                role="switch"
                disabled={save.isPending}
                checked={query.data[category]}
                onChange={(event) =>
                  query.data && save.mutate({ ...query.data, [category]: event.target.checked })
                }
              />
              {t("notifications." + category)}
            </label>
          ),
        )}
      {save.isSuccess && <p role="status">{t("ledger.saved")}</p>}
      {save.isError && <p role="alert">{t("auth.error")}</p>}
    </article>
  );
}
