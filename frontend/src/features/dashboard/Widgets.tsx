import {
  Wallet,
  CreditCard,
  Landmark,
  Banknote,
  ShoppingBag,
  Utensils,
  Car,
  Lightbulb,
  HeartPulse,
  House,
  Briefcase,
  ShoppingCart,
  Tag,
  Ticket,
  Wifi,
  Repeat,
  type LucideIcon,
} from "lucide-react";
import type { CategoryLabel } from "@finsight/shared";
import type { WidgetProps } from "./Summary";
const categoryIcons: Record<string, LucideIcon> = {
  Groceries: ShoppingCart,
  Dining: Utensils,
  Transport: Car,
  Utilities: Lightbulb,
  Healthcare: HeartPulse,
  Rent: House,
  Shopping: ShoppingBag,
  Salary: Briefcase,
  Freelance: Briefcase,
  Entertainment: Ticket,
  Internet: Wifi,
  Subscriptions: Repeat,
};
const types: Record<string, LucideIcon> = {
  bank: Landmark,
  savings: Landmark,
  current: Landmark,
  investment: Landmark,
  loan: CreditCard,
  other: Wallet,
  cash: Banknote,
  wallet: Wallet,
  credit_card: CreditCard,
};
function CategoryIcon({ category }: { category: CategoryLabel | null }) {
  const Icon = category?.isDefault ? (categoryIcons[category.name] ?? Tag) : Tag;
  return (
    <span className="badge-icon">
      <Icon size={16} />
    </span>
  );
}
export function Recent({ data, format }: WidgetProps) {
  const { money, label, date, category } = format;
  return (
    <section className="panel transactions">
      <h2>{label("recent")}</h2>
      {!data.recent.length && <p>{label("empty")}</p>}
      {data.recent.map((row) => {
        const type = row.type;
        return (
          <div className="entry" key={row.id}>
            <CategoryIcon category={row.category} />
            <div>
              <strong>{row.description}</strong>
              <small>
                {category(row.category)} · {row.account}
              </small>
              <small>{date(row.date)}</small>
            </div>
            <div className={"right " + type}>
              <strong>
                {["expense", "split", "decrease"].includes(type)
                  ? "−"
                  : ["income", "refund", "increase"].includes(type)
                    ? "+"
                    : ""}
                {money(row.amount)}
              </strong>
              <small>
                {label(type)} · {row.currency}
              </small>
            </div>
          </div>
        );
      })}
    </section>
  );
}
export function Accounts({ data, format }: WidgetProps) {
  const { money, label } = format;
  return (
    <section className="panel accounts">
      <h2>{label("accounts")}</h2>
      <p>
        {label("balance")} · {data.currency}
      </p>
      {!data.accounts.length && <p>{label("noAccounts")}</p>}
      {data.accounts.map((account) => {
        const type = account.accountType;
        const Icon = types[type] ?? Wallet;
        const liability = account.balance.startsWith("-");
        return (
          <div className="account-row" key={account.id}>
            <div className="entry">
              <span className="badge-icon">
                <Icon size={17} />
              </span>
              <div>
                <strong>{account.name}</strong>
                <small>
                  {Object.hasOwn(types, type) ? label(type) : type} ·{" "}
                  {label(liability ? "liability" : "asset")}
                </small>
              </div>
              <div className="right">
                <strong className={liability ? "negative" : ""}>{money(account.balance)}</strong>
                <small>{account.currency}</small>
              </div>
            </div>
            <div aria-hidden className={"axis " + (liability ? "debt" : "")}>
              <i style={{ width: "calc(" + account.weight + "% / 2)" }} />
            </div>
          </div>
        );
      })}
    </section>
  );
}
export function Categories({ data, format }: WidgetProps) {
  const { category, label, money } = format;
  return (
    <section className="panel leaders">
      <h2>{label("top")}</h2>
      {!data.categories.length && <p>{label("empty")}</p>}
      {data.categories.slice(0, 5).map((row, index) => (
        <div className="category-row" key={index}>
          <div className="entry">
            <CategoryIcon category={row.category} />
            <div>
              <strong>{category(row.category)}</strong>
              {row.previous !== null && (
                <small>
                  {label("prior")} {money(row.previous)}
                </small>
              )}
            </div>
            <div className="right">
              <strong>{money(row.amount)}</strong>
              <small>{row.share}%</small>
            </div>
          </div>
          <div className="track">
            <i style={{ width: row.share + "%" }} />
          </div>
        </div>
      ))}
    </section>
  );
}
export function Insights({ data, format }: WidgetProps) {
  const { label, category, money } = format;
  const first = data.categories[0];
  return (
    <section className="panel insights">
      <h2>{label("insights")}</h2>
      {!data.insights.length && <p>{label("empty")}</p>}
      {data.insights.map((key) => (
        <div key={key}>
          <Lightbulb size={17} />
          <div>
            {label(key)}
            {key === "leader" && first && (
              <strong>
                {category(first.category)} · {first.share}%
              </strong>
            )}
            {["surplus", "deficit"].includes(key) && <strong>{money(data.totals.net)}</strong>}
          </div>
        </div>
      ))}
    </section>
  );
}
