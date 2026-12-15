import { useState, type FormEvent } from "react";
import { RefreshCw, SlidersHorizontal } from "lucide-react";
import type { Dashboard, DashboardFilters, Period } from "@finsight/shared";
import { useTranslation } from "react-i18next";
import type { Format } from "./format";

interface Props {
  data: Dashboard;
  format: Format;
  filters: DashboardFilters;
  name: string;
  updated: number;
  busy: boolean;
  onChange: (input: DashboardFilters) => void;
  refresh: () => void;
}
const periods: Period[] = [
  "today",
  "week",
  "month",
  "lastMonth",
  "three",
  "six",
  "year",
  "lastYear",
  "custom",
];
export function DashboardHeader({
  data,
  format,
  filters,
  name,
  onChange,
  refresh,
  updated,
  busy,
}: Props) {
  const { t, i18n } = useTranslation();
  const { label, date } = format;
  const [custom, setCustom] = useState(filters.period === "custom");
  const [invalid, setInvalid] = useState(false);
  const currencies = [...new Set([data.currency, ...data.options.map((a) => a.currency)])];
  const accounts = data.options.filter((a) => a.currency === data.currency);
  function changePeriod(period: Period) {
    setCustom(period === "custom");
    setInvalid(false);
    if (period !== "custom") onChange({ ...filters, period, start: undefined, end: undefined });
  }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const start = String(form.get("start")),
      end = String(form.get("end"));
    if (
      !start ||
      !end ||
      start > end ||
      start < "1900-01-01" ||
      end > "9998-12-31" ||
      Date.parse(end) - Date.parse(start) >= 366 * 86400000
    ) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    onChange({ ...filters, period: "custom", start, end });
  }
  return (
    <header className="finance-head">
      <div>
        <p className="welcome">
          {t("finance.greeting", { name })} · {date(data.today)}
        </p>
        <h1>{label("overview")}</h1>
      </div>
      <div className="finance-filters">
        <SlidersHorizontal size={16} aria-hidden />
        <select
          aria-label={label("period")}
          value={custom ? "custom" : filters.period}
          onChange={(e) => changePeriod(e.target.value as Period)}
        >
          {periods.map((p) => (
            <option value={p} key={p}>
              {label(p)}
            </option>
          ))}
        </select>
        <select
          aria-label={label("account")}
          value={filters.account ?? ""}
          onChange={(e) => onChange({ ...filters, account: e.target.value || undefined })}
        >
          <option value="">{label("all")}</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select
          aria-label={label("currency")}
          value={data.currency}
          onChange={(e) => onChange({ ...filters, currency: e.target.value, account: undefined })}
        >
          {currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button
          disabled={busy}
          aria-label={label("refresh")}
          title={label("refresh")}
          onClick={refresh}
        >
          <RefreshCw size={16} />
        </button>
      </div>
      {custom && (
        <form noValidate onSubmit={apply}>
          {(["start", "end"] as const).map((key) => (
            <label key={key}>
              {label(key)}
              <input type="date" name={key} defaultValue={data.range[key]} />
            </label>
          ))}
          <button>{label("apply")}</button>
          {invalid && <span role="alert">{label("invalid")}</span>}
        </form>
      )}
      <div className="date-note">
        <span>
          {date(data.range.start)} – {date(data.range.end)} · {data.timezone}
        </span>
        <span aria-live="polite">
          {busy
            ? label("loading")
            : label("updated") + " " + new Date(updated).toLocaleTimeString(i18n.language)}
        </span>
      </div>
    </header>
  );
}
