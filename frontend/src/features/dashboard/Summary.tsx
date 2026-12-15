import { ArrowDownLeft, ArrowUpRight, Wallet, Percent, PiggyBank } from "lucide-react";
import type { Dashboard, Totals } from "@finsight/shared";
import type { Format } from "./format";
export interface WidgetProps {
  data: Dashboard;
  format: Format;
}
const cards = [
  ["income", ArrowDownLeft],
  ["expense", ArrowUpRight],
  ["net", PiggyBank],
  ["rate", Percent],
] as const;
function value(key: keyof Totals, totals: Totals, format: Format) {
  if (key === "rate")
    return totals.rate === null ? "—" : format.number(totals.rate).replace(/^\+/, "") + "%";
  return format.money(totals[key]);
}
export function Summary({ data, format }: WidgetProps) {
  const { label, money, date } = format;
  return (
    <section aria-label={label("overview")}>
      <div className="metric-grid">
        <article className="metric balance">
          <div>
            <Wallet size={18} />
            {label("balance")}
          </div>
          <strong>{money(data.balance)}</strong>
          <small>
            {label("accounts")} · {data.accounts.length}
          </small>
          {data.balanceChange !== null && (
            <small>
              {label("movement")} {money(data.balanceChange)}
            </small>
          )}
          <svg viewBox="0 0 86 50" aria-hidden="true">
            <g fill="none" stroke="currentColor" strokeWidth="1.4">
              {[0, 6, 12, 18, 24].map((y) => (
                <path
                  key={y}
                  d={"M0 " + (32 + y) + " Q30 " + (4 + y) + " 51 " + (14 + y) + " T90 " + y}
                />
              ))}
            </g>
          </svg>
        </article>
        {cards.map(([key, Icon]) => {
          const change = data.change[key];
          const negative = data.totals[key]?.startsWith("-");
          return (
            <article key={key} className={"metric " + key}>
              <div>
                <Icon size={18} />
                {label(key)}
              </div>
              <strong className={negative ? "negative" : ""}>
                {value(key, data.totals, format)}
              </strong>
              {data.previous && (
                <small>
                  {label("prior")} {value(key, data.previous, format)}
                </small>
              )}
              {change !== null && (
                <b>
                  {format.number(change)} {key === "rate" ? label("points") : "%"}
                </b>
              )}
              {key === "rate" && <small>{label("formula")}</small>}
            </article>
          );
        })}
      </div>
      {data.previous && (
        <p className="comparison">
          {label("prior")} · {date(data.comparison.start)} – {date(data.comparison.end)}
        </p>
      )}
    </section>
  );
}
