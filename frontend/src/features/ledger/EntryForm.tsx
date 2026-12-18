import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Sheet } from "./Ledger";
import { localDate, types, payments, useLabels, useWrite, type Catalog, type Row } from "./model";
import { request } from "../auth/api";
const amount = z
  .string()
  .regex(/^\d{1,15}(\.\d{1,4})?$/)
  .refine((s) => /[1-9]/.test(s));
const schema = z.object({
  amount,
  accountId: z.string().min(1),
  type: z.string(),
  date: z.string().date(),
  description: z.string().trim().min(1),
  merchant: z.string(),
  notes: z.string(),
  payment: z.string(),
  tags: z.array(z.string()),
  categoryId: z.string(),
  destinationId: z.string(),
  fee: z.string(),
  originalId: z.string(),
  splits: z.array(z.object({ categoryId: z.string(), amount: z.string() })),
});
type Fields = z.infer<typeof schema>;
export interface Draft {
  row?: Row;
  mode: string;
  account?: string;
}
export async function upload(file: File, transactionId: string) {
  if (
    file.size > 700000 ||
    !["image/png", "image/jpeg", "image/webp", "application/pdf"].includes(file.type)
  )
    throw Error("INVALID_FILE");
  const reader = new FileReader();
  const base64 = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result).split(",")[1]!);
    reader.onerror = () => reject(Error("INVALID_FILE"));
    reader.readAsDataURL(file);
  });
  await request("/ledger/receipts", { base64, transactionId }, "POST", crypto.randomUUID());
}
export function EntryForm({
  catalog,
  zone,
  draft,
  close,
}: {
  catalog: Catalog;
  zone: string;
  draft: Draft;
  close: () => void;
}) {
  const { label, name } = useLabels();
  const { t } = useTranslation();
  const { row, mode } = draft;
  const editing = mode === "edit";
  const refund = mode === "refund";
  const active = catalog.accounts.filter((a) => a.isActive);
  const blank = { categoryId: "", amount: "" };
  const {
    register,
    control,
    watch,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: {
      type: refund ? "refund" : (row?.type ?? (mode === "adjust" ? "increase" : "expense")),
      date: localDate(zone, row && !refund ? new Date(row.transactionDate) : new Date()),
      accountId: row?.accountId ?? draft.account ?? active[0]?.id ?? "",
      description: row?.description ?? "",
      amount: row?.amount ?? "",
      fee: row?.fee ?? "0",
      merchant: row?.merchant ?? "",
      notes: row?.notes ?? "",
      categoryId: row?.categoryId ?? "",
      payment: row?.payment ?? "other",
      destinationId: row?.destinationId ?? "",
      tags: row?.tags ?? [],
      originalId: (refund ? row?.id : row?.originalId) ?? "",
      splits: row?.splits.length ? row.splits : [blank, blank],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "splits" });
  const type = watch("type");
  const currency = active.find((a) => a.id === watch("accountId"))?.currency;
  const categories = catalog.categories
    .filter((c) => c.isActive && c.type === (type === "income" ? "income" : "expense"))
    .map((c) => (
      <option key={c.id} value={c.id}>
        {c.parentId ? name(catalog.categories.find((p) => p.id === c.parentId)) + " / " : ""}
        {name(c)}
      </option>
    ));
  const write = useWrite();
  const cache = useQueryClient();
  const [file, setFile] = useState<File>();
  const [partial, setPartial] = useState(false);
  const submit = handleSubmit(async (values, event) => {
    const another =
      (event?.nativeEvent as SubmitEvent)?.submitter?.getAttribute("value") === "again";
    const transfer = values.type === "transfer";
    const body = {
      ...values,
      currency,
      externalId: editing ? row?.externalId : undefined,
      categoryId: ["expense", "income", "refund", "transfer"].includes(type)
        ? values.categoryId || null
        : null,
      fee: transfer ? values.fee || "0" : "0",
      destinationId: transfer ? values.destinationId : null,
      originalId: type === "refund" ? values.originalId || null : null,
      splits: type === "split" ? values.splits : [],
    };
    try {
      const result = await write.mutateAsync({
        path: "/ledger/transactions" + (editing ? "/" + row?.id : ""),
        body,
        method: editing ? "PATCH" : "POST",
      });
      if (file)
        try {
          await upload(file, result.id);
          await cache.invalidateQueries({ queryKey: ["ledger"] });
        } catch {
          setPartial(true);
          return;
        }
      if (!another) close();
      else {
        reset({
          ...values,
          description: "",
          amount: "",
          notes: "",
          merchant: "",
          splits: [blank, blank],
        });
        write.reset();
      }
    } catch {
      return;
    }
  });
  if (!active.length)
    return (
      <Sheet title={label(mode)} close={close}>
        {label("noAccounts")}
      </Sheet>
    );
  return (
    <Sheet title={label(mode)} close={close}>
      {partial ? (
        <p role="alert">{label("partial")}</p>
      ) : (
        <form onSubmit={submit}>
          <label>
            {label("type")}
            <select {...register("type")}>
              {types.map((k) => (
                <option value={k} key={k}>
                  {label(k)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {label("amount")} {currency}
            <input
              className="amount"
              inputMode="decimal"
              placeholder="0.00"
              required
              {...register("amount")}
            />
          </label>
          <label>
            {label("account")}
            <select required {...register("accountId")}>
              {active.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.currency}
                </option>
              ))}
            </select>
          </label>
          {type === "transfer" && (
            <>
              <label>
                {label("destination")}
                <select required {...register("destinationId")}>
                  <option value="">{label("chooseDestination")}</option>
                  {active
                    .filter((a) => a.id !== watch("accountId"))
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} · {a.currency}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                {label("fee")}
                <input inputMode="decimal" placeholder="0.00" {...register("fee")} />
              </label>
            </>
          )}
          {type === "refund" && (
            <label>
              {label("original")}
              <input placeholder={t("placeholders.original")} {...register("originalId")} />
            </label>
          )}
          {type === "split" ? (
            <fieldset>
              <legend>{label("split")}</legend>
              {fields.map((field, i) => (
                <footer key={field.id}>
                  <select
                    required
                    aria-label={label("category")}
                    {...register(`splits.${i}.categoryId`)}
                  >
                    <option value="">{label("chooseCategory")}</option>
                    {categories}
                  </select>
                  <input
                    required
                    inputMode="decimal"
                    placeholder={t("placeholders.split")}
                    aria-label={label("amount")}
                    {...register(`splits.${i}.amount`)}
                  />
                  {i > 1 && (
                    <button type="button" onClick={() => remove(i)}>
                      −
                    </button>
                  )}
                </footer>
              ))}
              <button type="button" onClick={() => append(blank)}>
                {label("add")}
              </button>
            </fieldset>
          ) : (
            !["increase", "decrease"].includes(type) &&
            !(type === "refund" && watch("originalId")) && (
              <label>
                {label("category")}
                <select {...register("categoryId")}>
                  <option value="">{label("uncategorized")}</option>
                  {categories}
                </select>
              </label>
            )
          )}
          <label>
            {label("date")}
            <input type="date" required {...register("date")} />
          </label>
          <label>
            {label("description")}
            <input
              required
              placeholder={t("placeholders.description")}
              {...register("description")}
            />
          </label>
          <label>
            {label("merchant")}
            <input placeholder={t("placeholders.merchant")} {...register("merchant")} />
          </label>
          <label>
            {label("payment")}
            <select {...register("payment")}>
              {payments.map((p) => (
                <option key={p} value={p === "bankPayment" ? "bank" : p}>
                  {label(p)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {label("tags")}
            <select multiple {...register("tags")}>
              {catalog.tags
                .filter((t) => t.isActive)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {label("notes")}
            <textarea placeholder={t("placeholders.notes")} {...register("notes")} />
          </label>
          <label>
            {label("receipt")} · 700 KB
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setFile(e.target.files?.[0])}
            />
          </label>
          {(Object.keys(errors).length > 0 || write.error) && (
            <p role="alert">{label(write.error?.message ?? "invalid")}</p>
          )}

          <footer>
            <button disabled={isSubmitting} className="primary">
              {label("save")}
            </button>
            {!editing && !file && (
              <button value="again" disabled={isSubmitting}>
                {label("again")}
              </button>
            )}
          </footer>
        </form>
      )}
    </Sheet>
  );
}
