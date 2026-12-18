import { Link } from "react-router-dom";
import type { PlanKind } from "@finsight/shared";
import { useFormat, usePlanQuery } from "./model";
export function Overview({ currency, account }: { currency: string; account?: string }) {
  return (
    <div className="plan-snapshot">
      {(["budgets", "goals"] as const).map((kind) => (
        <Snapshot key={kind} kind={kind} currency={currency} account={account} />
      ))}
    </div>
  );
}
function Snapshot({
  kind,
  currency,
  account,
}: {
  kind: PlanKind;
  currency: string;
  account?: string;
}) {
  const { label, money, pct } = useFormat(currency);
  const params = new URLSearchParams({ currency });
  if (account) params.set("accountId", account);
  const { data } = usePlanQuery("/" + kind + "/summary?" + params);
  const s = data?.summary,
    b = kind === "budgets";
  return (
    <section className="panel">
      <Link to={"/" + kind}>
        <strong>
          {label(kind)} · {currency}
        </strong>
      </Link>
      <p>{label("now")}</p>
      {s && (
        <>
          <p>
            {label("active")} {s.active} · {label(b ? "near" : "soon")} {s.near}
            {b ? " · " + label("exceeded") + " " + s.exceeded : ""}
          </p>
          {s.scope && (
            <p>
              {b ? s.scope : label("allocated")} · {money(s.value)} / {money(s.limit)} ·{" "}
              {pct(s.percent)}
            </p>
          )}
        </>
      )}
    </section>
  );
}
