import { lazy, Suspense, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { PlanKind, PlanCard, PlanEntry, PlanPage } from "@finsight/shared";
import { Plus, ArrowLeft, ArrowUpRight } from "lucide-react";
import { useLedger, useLabels, type Catalog } from "../ledger/model";
import { useFormat, usePlanQuery, icons, type Action, type Screen } from "./model";
import { PlanForm } from "./PlanForm";
import "./planning.css";
const Charts = lazy(() => import("./PlanCharts"));
type Open = (action: Action, card?: PlanCard, entry?: PlanEntry) => void;
function Tile({
  card: c,
  open,
  kind,
  detail,
  report,
}: {
  report?: string;
  card: PlanCard;
  open: Open;
  kind: PlanKind;
  detail: boolean;
}) {
  const { label, day, money, pct } = useFormat(c.currency);
  const { data } = useLedger<Catalog>("catalog");
  const { name } = useLabels();
  const budget = kind === "budgets";
  const Icon = icons[c.category as keyof typeof icons] ?? icons.other;
  const action = (a: Action) => <button onClick={() => open(a, c)}>{label(a)}</button>;
  return (
    <article className="plan-tile" data-status={c.status}>
      <header>
        <span className="plan-icon" style={{ color: c.color }}>
          <Icon />
        </span>
        <strong>{c.name}</strong>
        <small>{label(c.status)}</small>
      </header>
      <div>
        {c.categoryId
          ? name(data?.categories.find((v) => v.id === c.categoryId))
          : label(c.category)}{" "}
        ·{" "}
        {c.accountId
          ? data?.accounts.find((a) => a.id === c.accountId)?.name
          : label(budget ? "allAccounts" : "virtualShort")}
      </div>
      <p>
        {budget ? day(c.start) + " – " : ""}
        {c.end ? day(c.end) : label("open")} {!budget && " · " + label(c.priority)}
      </p>
      <div className="plan-value">
        <strong>{money(c.value)}</strong> / {money(c.limit)}
      </div>
      <progress
        aria-label={c.name + " " + pct(c.percent)}
        value={Math.min(100, Number(c.percent))}
        max="100"
        style={{
          color: c.status === "exceeded" ? "#b42318" : c.status === "near" ? "#ae6000" : c.color,
        }}
      />
      <div className="plan-line">
        <span>
          {label("remaining")} <b>{money(c.remaining)}</b>
        </span>
        <strong>{pct(c.percent)}</strong>
      </div>
      {budget ? (
        <p>
          {label("threshold").replace(" (%)", "")} {c.threshold}% · {label("carry")}{" "}
          {money(c.carry)}
        </p>
      ) : (
        <p>
          {label(c.indicator)}
          {Number(c.over) > 0 && " · " + label("over") + " " + money(c.over)}
        </p>
      )}
      <footer>
        {!detail && (
          <Link to={"/" + kind + "/" + c.id + (report ? "?date=" + report : "")}>
            {label("details")}
            <ArrowUpRight />
          </Link>
        )}
        {!budget && !c.archived && !c.paused && (
          <button className="primary" onClick={() => open("deposit", c)}>
            {label("deposit")}
          </button>
        )}
        <details>
          <summary>{label("more")}</summary>
          {c.archived ? (
            action("restore")
          ) : (
            <>
              {(!budget || c.monthly || c.status !== "ended") && action("edit")}
              {budget ? (
                action("duplicate")
              ) : (
                <>
                  {!c.paused && action("withdraw")}
                  {c.status !== "completed" && action(c.paused ? "resume" : "pause")}
                </>
              )}
              {action("archive")}
            </>
          )}
        </details>
      </footer>
    </article>
  );
}
function History({ card: c, kind, open }: { card: PlanCard; kind: PlanKind; open: Open }) {
  const [page, setPage] = useState(1);
  const { label, money, day, t } = useFormat(c.currency);
  const budget = kind === "budgets";
  const entries = usePlanQuery<PlanEntry[]>(
    "/" +
      kind +
      "/" +
      c.id +
      (budget ? "/transactions" : "/contributions") +
      "?page=" +
      page +
      "&date=" +
      c.start,
  );
  const notices = usePlanQuery<{ items: { id: string; event: string }[] }>(
    "/notifications?planId=" + c.id,
  );
  const metrics = budget
    ? { base: c.base, net: c.net, carry: c.carry, projected: c.projected }
    : { planned: c.planned, required: c.required, average: c.average, gap: c.gap };
  return (
    <>
      <article>
        <h2>{label("insights")}</h2>
        {c.notes && <p>{c.notes}</p>}
        <div className="plan-grid">
          {Object.entries(metrics).map(([k, v]) => (
            <div key={k}>
              {label(k)}
              <strong>{v === null ? "—" : money(v)}</strong>
            </div>
          ))}
        </div>
        {c.days !== null && (
          <p>
            {label(c.days < 0 ? "past" : "days")} {Math.abs(c.days)}
          </p>
        )}
        {budget ? (
          <p>
            {c.indicator === "risk" && label("risk") + " "}
            {c.projected ? t("plan.pace", { count: c.elapsed }) : label("insufficient")}
          </p>
        ) : (
          <>
            <p>
              {label("estimate")} ·{" "}
              {c.estimate
                ? day(c.estimate)
                : label(
                    c.status === "completed" ? "achieved" : !c.end ? "open" : "insufficient",
                  )}{" "}
              {c.estimate && c.end && label(c.estimate > c.end ? "later" : "earlier")}
            </p>
            <p>{label("basis")}</p>
          </>
        )}
        <Link to="/notifications">{t("notifications.title")}</Link>
        {notices.data?.items.map((n) => (
          <p key={n.id}>{t("notifications." + n.event)}</p>
        ))}
      </article>
      <article>
        <h2>{label(budget ? "transactions" : "entries")}</h2>
        {entries.isPending && <p role="status">{t("auth.loading")}</p>}
        {entries.isError && <button onClick={() => entries.refetch()}>{t("finance.retry")}</button>}
        {entries.data?.length === 0 && <p>{label("empty")}</p>}
        {entries.data?.map((e) => (
          <div key={e.id} className="plan-line record">
            <span>
              {day(e.day)} · {e.notes} {e.reference}
            </span>
            <strong>
              {e.withdrawal ? "−" : ""}
              {money(e.amount)}
            </strong>
            {budget ? (
              <Link to={"/transactions?id=" + e.id}>{label("details")}</Link>
            ) : e.correctedAt ? (
              label("superseded")
            ) : (
              !c.archived &&
              !c.paused && <button onClick={() => open("correct", c, e)}>{label("correct")}</button>
            )}
          </div>
        ))}
        <footer>
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t("finance.prior")}
          </button>
          <button disabled={entries.data?.length !== 20} onClick={() => setPage(page + 1)}>
            {t("finance.next")}
          </button>
        </footer>
      </article>
    </>
  );
}
function Summary({ data, kind }: { data: PlanPage; kind: PlanKind }) {
  const { label, money, pct } = useFormat(data.currency);
  const s = data.summary,
    b = kind === "budgets";
  return (
    <>
      <div className="plan-grid totals">
        {(!b || s.scope) && (
          <>
            <div>
              {label(b ? "budgeted" : "target")}
              <strong>{money(s.limit)}</strong>
            </div>
            <div>
              {label(b ? "used" : "allocated")}
              <strong>{money(s.value)}</strong>
              {pct(s.percent)}
            </div>
            <div>
              {label("remaining")}
              <strong>{money(s.remaining)}</strong>
            </div>
          </>
        )}
        <div>
          {label("active")}
          <strong>{s.active}</strong>
          {label(b ? "near" : "soon")} {s.near} · {label(b ? "exceeded" : "completed")}{" "}
          {b ? s.exceeded : s.completed}
        </div>
      </div>
      <p>{b ? label("overlap") + " " + s.scope : label("virtual")}</p>
    </>
  );
}
export default function Planning({ kind }: { kind: PlanKind }) {
  const { id } = useParams();
  return <Workspace key={kind + id} kind={kind} id={id} />;
}
function Workspace({ kind, id }: { kind: PlanKind; id?: string }) {
  const budget = kind === "budgets",
    navigate = useNavigate();
  const [params] = useSearchParams();
  const date = params.get("date");
  const [filters, setFilters] = useState<Record<string, string>>(budget && date ? { date } : {});
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<{ action: Action; card?: PlanCard; entry?: PlanEntry }>();
  const [saved, setSaved] = useState(false);
  const open: Open = (action, card, entry) => {
    setSaved(false);
    setForm({ action, card, entry });
  };
  const base = "/" + kind;
  const query = new URLSearchParams({ ...filters, page: String(page) });
  const list = usePlanQuery(base + "?" + query);
  const detail = usePlanQuery<PlanCard>(
    base + "/" + id + (filters.date ? "?date=" + filters.date : ""),
    !!id,
  );
  const { label, t } = useFormat(detail.data?.currency ?? list.data?.currency ?? "INR");
  const change = (key: string, v: string) => {
    const next = { ...filters };
    if (v) next[key] = v;
    else delete next[key];
    setFilters(next);
    setPage(1);
  };
  const states = budget
    ? ["healthy", "near", "full", "exceeded", "upcoming", "ended", "archived"]
    : ["active", "paused", "completed", "soon", "overdue", "archived"];
  const data = list.data;
  const items = id ? (detail.data ? [detail.data] : []) : (data?.items ?? []);
  const screen: Screen = {
    kind,
    today: data?.today ?? "",
    currency: detail.data?.currency ?? data?.currency ?? "INR",
  };
  return (
    <section className="workspace planning">
      <header>
        {id && (
          <Link to={base + (filters.date ? "?date=" + filters.date : "")}>
            <ArrowLeft />
            {label(kind)}
          </Link>
        )}
        <h1>{id ? (detail.data?.name ?? label(kind)) : label(kind)}</h1>
        {!id && (
          <button disabled={!data} className="primary" onClick={() => open("create")}>
            <Plus />
            {label("create" + kind)}
          </button>
        )}
      </header>
      {saved && <p role="status">{t("ledger.saved")}</p>}
      <div className="plan-tools">
        {!id && (
          <>
            <label>
              {label("search")}
              <input
                type="search"
                maxLength={100}
                placeholder={label("searchHint")}
                onChange={(e) => change("q", e.target.value)}
              />
            </label>
            <label>
              {label("status")}
              <select onChange={(e) => change("status", e.target.value)}>
                <option value="">{label("all")}</option>
                {states.map((v) => (
                  <option key={v} value={v}>
                    {label(v)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {label("currency")}
              <select
                value={filters.currency ?? data?.currency ?? ""}
                onChange={(e) => change("currency", e.target.value)}
              >
                {data?.currencies.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            {!budget && (
              <label>
                {label("sort")}
                <select onChange={(e) => change("sort", e.target.value)}>
                  <option value="deadline">{label("deadline")}</option>
                  <option value="priority">{label("priority")}</option>
                </select>
              </label>
            )}
          </>
        )}
        {budget && (
          <label>
            {label("report")}
            <input
              type="month"
              value={filters.date?.slice(0, 7) ?? data?.today.slice(0, 7) ?? ""}
              min="1900-01"
              max="2199-12"
              onChange={(e) => change("date", e.target.value ? e.target.value + "-01" : "")}
            />
          </label>
        )}
      </div>
      {list.isError || detail.isError ? (
        <button
          onClick={() => {
            void list.refetch();
            if (id) void detail.refetch();
          }}
        >
          {t("finance.retry")}
        </button>
      ) : !data || (id && !detail.data) ? (
        <p role="status" className="notification-loading">
          {t("auth.loading")}
        </p>
      ) : (
        <>
          {!id && <Summary data={data} kind={kind} />}
          {!items.length && <article>{label("empty")}</article>}
          <div className="plan-cards">
            {items.map((c) => (
              <Tile
                report={filters.date}
                key={c.id}
                kind={kind}
                card={c}
                open={open}
                detail={!!id}
              />
            ))}
          </div>
          {!id && (
            <footer>
              <button disabled={page === 1} onClick={() => setPage(page - 1)}>
                {t("finance.prior")}
              </button>
              {page}
              <button disabled={page * 12 >= data.total} onClick={() => setPage(page + 1)}>
                {t("finance.next")}
              </button>
            </footer>
          )}
          {id && detail.data && (
            <History key={detail.data.start} kind={kind} card={detail.data} open={open} />
          )}
          {items.length > 0 && (
            <Suspense fallback={<p>{t("auth.loading")}</p>}>
              <Charts kind={kind} items={items} detail={!!id} />
            </Suspense>
          )}
        </>
      )}
      {form && (
        <PlanForm
          {...screen}
          {...form}
          close={() => setForm(undefined)}
          saved={(key) => {
            setForm(undefined);
            if (form.action === "create" || form.action === "duplicate") navigate(base + "/" + key);
            else setSaved(true);
          }}
        />
      )}
    </section>
  );
}
