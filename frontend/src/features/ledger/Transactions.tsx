import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, SlidersHorizontal, Ellipsis } from "lucide-react";
import { Sheet } from "./Ledger";
import { API } from "../auth/api";
import {
  useLabels,
  useLedger,
  useWrite,
  types,
  payments,
  type Page,
  type Row,
  type Catalog,
} from "./model";
import { EntryForm, type Draft } from "./EntryForm";
import { Csv } from "./Csv";
export function Transactions({ catalog }: { catalog: Catalog }) {
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<Draft | undefined>(
    params.has("adjust") ? { mode: "adjust", account: params.get("accountId") ?? "" } : undefined,
  );
  const [sheet, setSheet] = useState("");
  const [detail, setDetail] = useState(params.get("id") ?? "");
  const [ids, select] = useState<string[]>([]);
  const [search, setSearch] = useState(params.get("q") ?? "");
  const { t, label, name, money, locale } = useLabels();
  const write = useWrite();
  const filters = new URLSearchParams(params);
  filters.delete("adjust");
  const page = Number(filters.get("page") || 1);
  const query = useLedger<Page>("transactions?" + filters);
  const { rows = [], total = 0, zone = "UTC" } = query.data ?? {};
  const current = rows.find((r) => r.id === detail);
  function update(next: URLSearchParams) {
    select([]);
    setParams(next, { replace: true });
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== (params.get("q") ?? "")) {
        const next = new URLSearchParams(params);
        next.delete("page");
        if (search) next.set("q", search);
        else next.delete("q");
        select([]);
        setParams(next, { replace: true });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search, params, setParams]);
  function sort(field: string) {
    filters.set("order", filters.get("order") === "asc" ? "desc" : "asc");
    filters.set("sort", field);
    filters.delete("page");
    update(filters);
  }
  function close() {
    setSheet("");
    setDetail("");
    setDraft(undefined);
    write.reset();
  }
  const account = (id: string) => catalog.accounts.find((a) => a.id === id)?.name;
  const category = (id?: string) => name(catalog.categories.find((c) => c.id === id));
  const options: Record<string, [string, string][]> = {
    type: types.map((k) => [k, label(k)]),
    accountId: catalog.accounts.map((a) => [a.id, a.name]),
    categoryId: catalog.categories.map((c) => [c.id, name(c)]),
    tag: catalog.tags.map((t) => [t.id, t.name]),
    payment: payments.map((k) => [k === "bankPayment" ? "bank" : k, label(k)]),
    deleted: [["yes", label("deleted")]],
  };
  const dropdown = (k: string) => (
    <label key={k}>
      {label(k)}
      <select name={k} defaultValue={sheet === "bulk" ? "" : (filters.get(k) ?? "")}>
        <option value="">{label(sheet === "bulk" ? "unchanged" : "any")}</option>
        {options[k]?.map(([v, n]) => (
          <option value={v} key={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
  const failure = write.error && <p role="alert">{label(write.error.message)}</p>;
  function applyBulk(body: object) {
    write.mutate(
      { path: "/ledger/bulk", body: { ids, ...body } },
      {
        onSuccess: () => {
          select([]);
          close();
        },
      },
    );
  }
  return (
    <>
      <header>
        <strong>
          {total.toLocaleString(locale)} {label("transactions")}
        </strong>
        <footer>
          <button
            className="primary"
            disabled={!query.data}
            onClick={() => setDraft({ mode: "add", account: params.get("accountId") ?? undefined })}
          >
            <Plus />
            {label("add")}
          </button>
          {["import", "export"].map((k) => (
            <button key={k} onClick={() => setSheet(k)}>
              {label(k)}
            </button>
          ))}
        </footer>
      </header>
      <footer>
        <input
          type="search"
          aria-label={label("search")}
          placeholder={label("search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button onClick={() => setSheet("filters")}>
          <SlidersHorizontal />
          {label("filters")}
        </button>
        <button
          onClick={() => {
            setSearch("");
            update(new URLSearchParams());
          }}
        >
          {label("reset")}
        </button>
        {!!ids.length && (
          <button onClick={() => setSheet("bulk")}>
            {label("bulk")} ({ids.length})
          </button>
        )}
      </footer>
      {sheet === "filters" && (
        <Sheet title={label(sheet)} close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const next = new URLSearchParams();
              if (search) next.set("q", search);
              new FormData(e.currentTarget).forEach((v, k) => {
                if (v) next.set(k, String(v));
              });
              update(next);
              close();
            }}
          >
            {Object.keys(options).map(dropdown)}
            {["start", "end", "currency", "min", "max", "merchant"].map((k) => (
              <label key={k}>
                {label(k)}
                <input
                  placeholder={["start", "end"].includes(k) ? undefined : t("placeholders." + k)}
                  name={k}
                  defaultValue={filters.get(k) ?? ""}
                  type={["start", "end"].includes(k) ? "date" : "text"}
                />
              </label>
            ))}
            <button className="primary">{label("apply")}</button>
          </form>
        </Sheet>
      )}
      {sheet === "bulk" && (
        <Sheet title={label(sheet)} close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              if (data.get("categoryId") || data.get("tag"))
                applyBulk(Object.fromEntries([...data].filter(([, v]) => v)));
            }}
          >
            {dropdown("categoryId")}
            {dropdown("tag")}
            <button disabled={write.isPending}>{label("apply")}</button>
            <button
              type="button"
              disabled={write.isPending}
              onClick={() => confirm(label("confirm")) && applyBulk({ remove: true })}
            >
              {label("delete")}
            </button>
            {failure}
          </form>
        </Sheet>
      )}
      {["export", "import"].includes(sheet) && (
        <Csv
          mode={sheet}
          catalog={catalog}
          filters={filters}
          selected={rows.filter((r) => ids.includes(r.id))}
          zone={zone}
          close={close}
        />
      )}
      {query.isError ? (
        <button onClick={() => query.refetch()}>
          {label("invalid")} · {label("retry")}
        </button>
      ) : !query.data ? (
        <p>{label("loading")}</p>
      ) : !rows.length ? (
        <p>{label("empty")}</p>
      ) : (
        <article className="book">
          <div className="line headings">
            <span />
            {["transactionDate", "description", "category", "account", "type", "amount"].map((k) =>
              ["category", "account"].includes(k) ? (
                <span key={k}>{label(k)}</span>
              ) : (
                <button key={k} onClick={() => sort(k)}>
                  {label(k)} ↕
                </button>
              ),
            )}
          </div>
          {rows.map((r) => (
            <div className="line" key={r.id}>
              <input
                type="checkbox"
                disabled={!!r.deletedAt}
                aria-label={r.description}
                checked={ids.includes(r.id)}
                onChange={(e) =>
                  select(e.target.checked ? [...ids, r.id] : ids.filter((id) => id !== r.id))
                }
              />
              <small>
                {new Date(r.transactionDate).toLocaleDateString(locale, { timeZone: zone })}
              </small>
              <button className="plain" onClick={() => setDetail(r.id)}>
                {r.description}
              </button>
              <span>{r.type === "split" ? label("split") : category(r.categoryId)}</span>
              <span>
                {account(r.accountId)}
                {r.destinationId && " → " + account(r.destinationId)}
              </span>
              <small>{label(r.type)}</small>
              <strong className={r.type}>{money(r.amount, r.currency)}</strong>
              <button aria-label={label("details")} onClick={() => setDetail(r.id)}>
                <Ellipsis />
              </button>
            </div>
          ))}
        </article>
      )}
      <footer>
        {[-1, 1].map((delta) => (
          <button
            key={delta}
            disabled={delta < 0 ? page <= 1 : page * 20 >= total}
            onClick={() => {
              filters.set("page", String(page + delta));
              update(filters);
            }}
          >
            {label(delta < 0 ? "prior" : "next")}
          </button>
        ))}{" "}
        {page} / {Math.max(1, Math.ceil(total / 20))}
      </footer>
      {current && (
        <Details
          current={current}
          catalog={catalog}
          zone={zone}
          close={close}
          edit={(draft) => {
            setDetail("");
            setDraft(draft);
          }}
        />
      )}
      {draft && query.data && (
        <EntryForm draft={draft} catalog={catalog} zone={zone} close={close} />
      )}
    </>
  );
}
function Details({
  current,
  catalog,
  zone,
  close,
  edit,
}: {
  current: Row;
  catalog: Catalog;
  zone: string;
  close: () => void;
  edit: (draft: Draft) => void;
}) {
  const { label, name, money, locale } = useLabels();
  const write = useWrite();
  const account = (id: string) => catalog.accounts.find((a) => a.id === id)?.name;
  const category = (id?: string) => name(catalog.categories.find((c) => c.id === id));
  return (
    <Sheet title={current.description} close={close}>
      <h2>
        {label(current.type)} · {money(current.amount, current.currency)}
      </h2>
      <p>
        {current.id} · {account(current.accountId)}{" "}
        {current.destinationId && " → " + account(current.destinationId)} ·{" "}
        {category(current.categoryId)}
      </p>
      <p>
        {label("fee")} {current.fee} ·{" "}
        {label(current.payment === "bank" ? "bankPayment" : current.payment)} · {current.merchant}
      </p>
      <p>
        {current.notes}{" "}
        {current.tags.map((t) => catalog.tags.find((tag) => tag.id === t)?.name).join(", ")}
      </p>
      {current.originalId && (
        <p>
          {label("original")} {current.originalId}
        </p>
      )}
      {current.splits.map((s, i) => (
        <p key={i}>
          {category(s.categoryId)} · {money(s.amount, current.currency)}
        </p>
      ))}
      {(["transactionDate", "createdAt", "updatedAt"] as const).map((k) => (
        <p key={k}>
          {label(k)} · {new Date(current[k]).toLocaleString(locale, { timeZone: zone })}
        </p>
      ))}
      {!current.deletedAt &&
        current.attachments.map((a) => (
          <footer key={a.id}>
            <a target="_blank" rel="noreferrer" href={API + "/api/v1/ledger/receipts/" + a.id}>
              {label("receipt")} · {a.mime}
            </a>
            <button
              disabled={write.isPending}
              onClick={() =>
                confirm(label("confirm")) &&
                write.mutate({ path: "/ledger/receipts/" + a.id, method: "DELETE" })
              }
            >
              {label("delete")}
            </button>
          </footer>
        ))}
      <footer>
        {!current.deletedAt &&
          ["edit", "duplicate", ...(current.type === "expense" ? ["refund"] : [])].map((mode) => (
            <button
              key={mode}
              onClick={() => {
                edit({ row: current, mode });
              }}
            >
              {label(mode)}
            </button>
          ))}
        <button
          disabled={write.isPending}
          onClick={() => {
            if (current.deletedAt || confirm(label("confirm")))
              write.mutate(
                {
                  path:
                    "/ledger/transactions/" + current.id + (current.deletedAt ? "/restore" : ""),
                  method: current.deletedAt ? "POST" : "DELETE",
                },
                { onSuccess: close },
              );
          }}
        >
          {label(current.deletedAt ? "restore" : "delete")}
        </button>
      </footer>
      {write.error && <p role="alert">{label(write.error.message)}</p>}
    </Sheet>
  );
}
