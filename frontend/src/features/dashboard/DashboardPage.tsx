import { Overview as PlanOverview } from "../planning/Overview";
import { Link } from "react-router-dom";
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DashboardFilters } from "@finsight/shared";
import { useAuth, type AuthUser } from "../auth/AuthProvider";
import { useDashboard } from "./dashboard.api";
import { useFinance } from "./format";
import { DashboardHeader } from "./DashboardHeader";
import { Summary } from "./Summary";
import { Accounts, Categories, Insights, Recent } from "./Widgets";
import "./dashboard.css";

const Charts = lazy(() => import("./Charts"));
export function DashboardPage() {
  const { user } = useAuth();
  return user ? <Overview key={user.id} user={user} /> : null;
}

function Overview({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<DashboardFilters>({ period: "month" });
  const query = useDashboard(user.id, filters);
  const data = query.data;
  const format = useFinance(data?.currency ?? user.preferredCurrency);
  const refresh = () => void query.refetch();
  if (query.isError)
    return (
      <div className="finance panel" role="alert">
        <p>{t("finance.error")}</p>
        <button onClick={refresh}>{t("finance.retry")}</button>
        <button onClick={() => setFilters({ period: "month" })}>{t("finance.reset")}</button>
      </div>
    );
  if (!data) return <Skeleton />;
  const props = { data, format };
  return (
    <div className="finance">
      <DashboardHeader
        {...props}
        name={user.name}
        filters={filters}
        onChange={(next) => {
          window.scrollTo(0, 0);
          setFilters(next);
        }}
        busy={query.isFetching}
        updated={query.dataUpdatedAt}
        refresh={refresh}
      />
      <Summary {...props} />
      <PlanOverview currency={data.currency} account={filters.account} />
      <p className="ledger-scope">
        {t("ledger.scope")} <Link to="/transactions">{t("nav.transactions")}</Link> ·{" "}
        <Link to="/accounts">{t("nav.accounts")}</Link>
      </p>
      {!data.recent.length && (
        <div className="panel quiet" role="status">
          {format.label("empty")}
        </div>
      )}
      <div className="finance-grid">
        <Suspense fallback={<Skeleton />}>
          <Charts {...props} />
        </Suspense>
        <Recent {...props} />
        <Accounts {...props} />
        <Categories {...props} />
        <Insights {...props} />
      </div>
    </div>
  );
}
function Skeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" className="finance-loading">
      {t("finance.loading")}
      <div aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <section />
      <section />
    </div>
  );
}
