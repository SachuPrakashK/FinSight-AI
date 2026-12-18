import Papa from "papaparse";
import { useState } from "react";
import { localDate, useLabels, useWrite, type Catalog, type Page, type Row } from "./model";
import { request } from "../auth/api";
import { Sheet } from "./Ledger";
import { z } from "zod";
const columns = ["date", "description", "amount", "currency", "type", "category", "externalId"];
const sample = [columns, ["2026-12-01", "Market", "250", "INR", "expense", "", ""]];
function download(data: string[][]) {
  const csv = Papa.unparse(data, { escapeFormulae: /^[\s\uFEFF]*[=+@\-\t\r]/ });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  a.download = "finsight.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
interface Props {
  mode: string;
  catalog: Catalog;
  filters: URLSearchParams;
  selected: Row[];
  zone: string;
  close: () => void;
}
export function Csv(props: Props) {
  const { mode, catalog, filters, selected, zone, close } = props;
  const { label, name } = useLabels();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function exportRows(scope: string) {
    setBusy(true);
    try {
      const rows = scope === "selected" ? [...selected] : [];
      const query = new URLSearchParams(scope === "filtered" ? filters : undefined);
      if (scope !== "selected") {
        for (let i = 1; ; i++) {
          query.set("page", String(i));
          const result: Page = await request("/ledger/transactions?" + query);
          rows.push(...result.rows);
          if (rows.length >= result.total || !result.rows.length) break;
        }
      }
      const account = (id?: string) => catalog.accounts.find((a) => a.id === id)?.name ?? "";
      const category = (id?: string) =>
        id ? name(catalog.categories.find((c) => c.id === id)) : "";
      download([
        [
          "date",
          "description",
          "type",
          "amount",
          "currency",
          "account",
          "category",
          "merchant",
          "tags",
          "notes",
          "destination",
          "fee",
          "payment",
          "externalId",
        ],
        ...rows.map((r) => [
          localDate(zone, new Date(r.transactionDate)),
          r.description,
          r.type,
          r.amount,
          r.currency,
          account(r.accountId),
          r.splits.length
            ? r.splits.map((s) => category(s.categoryId) + " " + s.amount).join("; ")
            : category(r.categoryId),
          r.merchant ?? "",
          r.tags.map((id) => catalog.tags.find((t) => t.id === id)?.name).join(", "),
          r.notes ?? "",
          account(r.destinationId),
          r.fee,
          r.payment,
          r.externalId ?? "",
        ]),
      ]);
      close();
    } catch {
      setError(label("invalid"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title={label(mode)} close={close}>
      {mode === "export" ? (
        <footer>
          {["allRows", "filtered", "selected"].map((k) => (
            <button
              key={k}
              disabled={busy || (k === "selected" && !selected.length)}
              onClick={() => exportRows(k)}
            >
              {label(k)}
            </button>
          ))}
          {error}
        </footer>
      ) : (
        <Import catalog={catalog} />
      )}
    </Sheet>
  );
}
type Data = Record<string, string>;
type Issue = { index: number; kind: string };
function Import({ catalog }: Pick<Props, "catalog">) {
  const { label, name } = useLabels();
  const [table, setTable] = useState<string[][]>([]);
  const [rows, setRows] = useState<Data[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const write = useWrite();
  function clear() {
    setRows([]);
    setIssues([]);
    setError("");
    write.reset();
  }
  async function parse(file?: File) {
    clear();
    setTable([]);
    if (!file || file.size > 500000) return setError(label("INVALID_FILE"));
    const result = Papa.parse<string[]>(await file.text(), {
      skipEmptyLines: "greedy",
      delimiter: ",",
    });
    const header = result.data[0];
    if (
      result.errors.length ||
      !header ||
      result.data.length < 2 ||
      result.data.length > 201 ||
      header.length > 50 ||
      result.data.some((r) => r.length !== header.length)
    )
      return setError(label("invalid"));
    setTable(result.data);
  }
  async function preview(mapping: FormData) {
    clear();
    const invalid: Issue[] = [];
    const account = catalog.accounts.find((a) => a.id === mapping.get("accountId"));
    const records = table.slice(1).map((cells, index) => {
      const read = (key: string) => cells[Number(mapping.get(key))]?.trim() ?? "";
      const date =
        mapping.get("format") === "dmy"
          ? read("date").split("/").reverse().join("-")
          : read("date");
      const amount = read("amount");
      const type = read("type").toLowerCase();
      const category = catalog.categories.find(
        (c) =>
          c.isActive &&
          c.type === type &&
          (read("category")
            ? [c.name, name(c)].includes(read("category"))
            : c.id === mapping.get("categoryId")),
      );
      if (
        !account ||
        !["expense", "income"].includes(type) ||
        !z.string().date().safeParse(date).success ||
        !/^\d{1,15}(\.\d{1,4})?$/.test(amount) ||
        !/[1-9]/.test(amount) ||
        account.currency !== read("currency") ||
        !read("description") ||
        read("description").length > 250 ||
        read("externalId").length > 150 ||
        ((read("category") || mapping.get("categoryId")) && !category)
      )
        invalid.push({ index, kind: "invalid" });
      const row: Data = {
        accountId: account?.id ?? "",
        currency: read("currency"),
        type,
        amount,
        date,
        description: read("description"),
      };
      if (category) row.categoryId = category.id;
      if (read("externalId")) row.externalId = read("externalId");
      return row;
    });
    setRows(records);
    if (invalid.length) return setIssues(invalid);
    setBusy(true);
    try {
      const result = await request<{ issues: Issue[] }>("/ledger/import", {
        rows: records,
        preview: true,
      });
      setIssues(result.issues);
    } catch {
      setError(label("invalid"));
    } finally {
      setBusy(false);
    }
  }
  if (write.data)
    return (
      <p role="status">
        {label("imported")} {write.data.count}
      </p>
    );
  return (
    <>
      <p>{label("instructions")}</p>
      <button onClick={() => download(sample)}>{label("sample")}</button>
      <input
        aria-label="CSV"
        type="file"
        accept=".csv"
        disabled={busy || write.isPending}
        onChange={(e) => parse(e.target.files?.[0])}
      />
      {!!table.length && (
        <form
          onChange={clear}
          onSubmit={(e) => {
            e.preventDefault();
            void preview(new FormData(e.currentTarget));
          }}
        >
          <label>
            {label("account")}
            <select required name="accountId">
              {catalog.accounts
                .filter((a) => a.isActive)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.currency}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {label("category")}
            <select name="categoryId">
              <option value="">{label("chooseCategory")}</option>
              {catalog.categories
                .filter((c) => c.isActive)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {name(c)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {label("date")}
            <select name="format">
              <option>YYYY-MM-DD</option>
              <option value="dmy">DD/MM/YYYY</option>
            </select>
          </label>
          {columns.map((key, i) => (
            <label key={key}>
              {label(key)}
              <select
                required={i < 5}
                name={key}
                defaultValue={table[0]!.findIndex((h) => h.toLowerCase() === key.toLowerCase())}
              >
                <option value="-1">{label("skipColumn")}</option>
                {table[0]!.map((h, j) => (
                  <option value={j} key={j}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <button disabled={busy || write.isPending}>{label("preview")}</button>
        </form>
      )}
      {(error || write.error) && <p role="alert">{error || label(write.error!.message)}</p>}
      {rows.map((r, i) => {
        const issue = issues.find((v) => v.index === i);
        return (
          <p key={i}>
            {i + 2} · {r.date} · {r.description} · {r.amount} {r.currency} · {label(r.type)}{" "}
            {issue && <strong role="alert">{label(issue.kind)}</strong>}
          </p>
        );
      })}
      {!!rows.length && !error && !issues.some((i) => i.kind !== "possible") && (
        <button
          disabled={busy || write.isPending}
          className="primary"
          onClick={() =>
            confirm(label("confirm")) &&
            write.mutate({
              path: "/ledger/import",
              body: { rows, preview: false, allow: issues.length > 0 },
            })
          }
        >
          {label("import")} ({rows.length})
        </button>
      )}
    </>
  );
}
