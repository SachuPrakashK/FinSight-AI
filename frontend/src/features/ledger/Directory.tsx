import { useState } from "react";
import { Link } from "react-router-dom";
import { useForm } from "react-hook-form";
import { Wallet, Landmark, CreditCard, Coins, Tags, ChartLine, Plus } from "lucide-react";
import { Sheet } from "./Ledger";
import {
  accounts,
  useLabels,
  useWrite,
  type Account,
  type Category,
  type Named,
  type Catalog,
} from "./model";
const icons = {
  bank: Landmark,
  cash: Coins,
  credit_card: CreditCard,
  wallet: Wallet,
  investment: ChartLine,
  tags: Tags,
};
type Item = Account | Category | Named;
type Props = { section: string; catalog: Catalog };
export function Directory({ section, catalog }: Props) {
  const { label, money } = useLabels();
  return (
    <>
      {section === "accounts" && (
        <div className="tiles">
          {catalog.positions.map((p) => (
            <article key={p.currency}>
              {["assets", "liabilities", "position"].map((key, i) => (
                <p key={key}>
                  {label(key)}{" "}
                  <strong>{money([p.assets, p.liabilities, p.net][i]!, p.currency)}</strong>
                </p>
              ))}
            </article>
          ))}
        </div>
      )}
      <Collection section={section} catalog={catalog} />
      {section === "categories" && <Collection section="tags" catalog={catalog} />}
    </>
  );
}
function Collection({ section, catalog }: Props) {
  const { label, name, money } = useLabels();
  const [editing, setEditing] = useState<Item | null>();
  const items: Item[] =
    section === "accounts"
      ? catalog.accounts
      : section === "categories"
        ? catalog.categories
        : catalog.tags;
  const write = useWrite();
  function archive(item: Item) {
    if (item.isActive && !confirm(label("confirm"))) return;
    const account = "accountType" in item;
    write.mutate({
      path: account ? "/accounts/" + item.id : "/ledger/" + section,
      method: account ? "PATCH" : "POST",
      body: {
        ...(!account && {
          id: item.id,
          name: item.name,
          ...("type" in item && { type: item.type }),
        }),
        isActive: !item.isActive,
      },
    });
  }
  return (
    <>
      <header>
        <h2>{label(section)}</h2>
        <button className="primary" onClick={() => setEditing(null)}>
          <Plus />
          {label("add")}
        </button>
      </header>
      {write.error && <p role="alert">{label(write.error.message)}</p>}
      {!items.length && <p>{label("empty")}</p>}
      {[true, false].map((active) => {
        const group = items.filter((i) => i.isActive === active);
        return group.length ? (
          <section key={String(active)}>
            {!active && <h3>{label("archived")}</h3>}
            <div className="tiles">
              {group.map((item) => {
                const account = "accountType" in item ? item : null;
                const cat = "type" in item ? item : null;
                const Icon =
                  icons[(item.icon || account?.accountType || "tags") as keyof typeof icons] ??
                  (account ? Wallet : Tags);
                return (
                  <article key={item.id}>
                    <Icon color={item.color || "#217254"} />
                    <h3>{cat ? name(cat) : item.name}</h3>
                    {account && (
                      <>
                        <small>
                          {account.institution} · {label(account.accountType)} ·{" "}
                          {label(
                            ["credit_card", "loan"].includes(account.accountType)
                              ? "liability"
                              : "asset",
                          )}
                        </small>
                        <h2>{money(account.currentBalance, account.currency)}</h2>
                        {label("opening")} {money(account.openingBalance, account.currency)}
                        <p>{account.description}</p>
                      </>
                    )}
                    {cat && (
                      <p>
                        {label(cat.type)} ·{" "}
                        {cat.parentId &&
                          name(catalog.categories.find((c) => c.id === cat.parentId))}{" "}
                        ({catalog.usage.find((u) => u.id === item.id)?.count ?? 0})
                      </p>
                    )}
                    <footer>
                      <Link
                        to={
                          "/transactions?" +
                          (account ? "accountId" : cat ? "categoryId" : "tag") +
                          "=" +
                          encodeURIComponent(item.id)
                        }
                      >
                        {label("history")}
                      </Link>
                      {account && active && (
                        <Link to={"/transactions?accountId=" + item.id + "&adjust=1"}>
                          {label("adjust")}
                        </Link>
                      )}
                      <button onClick={() => setEditing(item)}>{label("edit")}</button>
                      <button disabled={write.isPending} onClick={() => archive(item)}>
                        {label(active ? "archive" : "restore")}
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null;
      })}
      {editing !== undefined && (
        <Editor
          section={section}
          catalog={catalog}
          item={editing}
          close={() => setEditing(undefined)}
        />
      )}
    </>
  );
}
function Editor({
  section,
  item,
  catalog,
  close,
}: Props & { item: Item | null; close: () => void }) {
  const { t, label, name } = useLabels();
  const { register, handleSubmit, watch } = useForm<Record<string, string>>();
  const write = useWrite();
  const account = item && "accountType" in item ? item : null;
  const category = item && "type" in item ? item : null;
  const isAccount = section === "accounts";
  const editingAccount = isAccount && item;
  const field = (key: string, value?: string, type = "text") => (
    <label>
      {label(key)}
      <input
        type={type}
        placeholder={
          type === "text"
            ? key === "opening"
              ? "0.00"
              : t(
                  "placeholders." +
                    (key === "name" ? section : key === "description" ? "accountNotes" : key),
                )
            : undefined
        }
        required={["name", "currency", "opening"].includes(key)}
        defaultValue={value ?? ""}
        {...register(key)}
      />
    </label>
  );
  return (
    <Sheet title={label(section)} close={close}>
      <form
        onSubmit={handleSubmit((values) => {
          const { opening, ...fields } = values;
          const body = isAccount
            ? { ...fields, ...(!item && { openingBalance: opening }) }
            : {
                ...fields,
                id: item?.id,
                ...(section === "categories" && {
                  type: category?.type ?? fields.type,
                  parentId: fields.parentId || null,
                }),
              };
          write.mutate(
            {
              path: isAccount ? "/accounts" + (item ? "/" + item.id : "") : "/ledger/" + section,
              method: editingAccount ? "PATCH" : "POST",
              body,
            },
            { onSuccess: close },
          );
        })}
      >
        {field("name", item?.name)}
        {isAccount && (
          <>
            <label>
              {label("type")}
              <select {...register("accountType")} defaultValue={account?.accountType}>
                {accounts.map((a) => (
                  <option key={a} value={a}>
                    {label(a)}
                  </option>
                ))}
              </select>
            </label>
            {field("currency", account?.currency ?? "INR")}
            {!item && field("opening", "0")}
            {field("institution", account?.institution)}
            {field("description", account?.description)}
          </>
        )}
        {section === "categories" && (
          <>
            <label>
              {label("type")}
              <select disabled={!!item} defaultValue={category?.type} {...register("type")}>
                {["expense", "income"].map((k) => (
                  <option key={k} value={k}>
                    {label(k)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {label("parent")}
              <select defaultValue={category?.parentId ?? ""} {...register("parentId")}>
                <option value="">{label("noParent")}</option>
                {catalog.categories
                  .filter(
                    (c) =>
                      c.isActive &&
                      !c.parentId &&
                      c.id !== item?.id &&
                      c.type === (category?.type ?? watch("type") ?? "expense"),
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {name(c)}
                    </option>
                  ))}
              </select>
            </label>
          </>
        )}
        {section !== "tags" && (
          <>
            {field("color", item?.color ?? "#247452", "color")}
            <label>
              {label("icon")}
              <select {...register("icon")} defaultValue={item?.icon ?? ""}>
                <option value="">{label("defaultIcon")}</option>
                {Object.keys(icons).map((key) => (
                  <option key={key} value={key}>
                    {label(key)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {write.error && <p role="alert">{label(write.error.message)}</p>}
        <button disabled={write.isPending} className="primary">
          {label("save")}
        </button>
      </form>
    </Sheet>
  );
}
