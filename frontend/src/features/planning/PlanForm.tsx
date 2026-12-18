import { useEffect, useRef } from "react";
import type { PlanCard, PlanEntry } from "@finsight/shared";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { X } from "lucide-react";
import { useLedger, useWrite, useLabels, type Catalog } from "../ledger/model";
import { categories, useFormat, type Screen, type Action } from "./model";

type Props = Screen & {
  action: Action;
  card?: PlanCard;
  entry?: PlanEntry;
  close: () => void;
  saved: (id: string) => void;
};
const numeric = z.string().regex(/^\d{1,15}(\.\d{1,4})?$/);
export function PlanForm({ action, card, entry, kind, today, currency, close, saved }: Props) {
  const { label, t } = useFormat(currency);
  const { name } = useLabels();
  const { data, error } = useLedger<Catalog>("catalog");
  const budget = kind === "budgets",
    editing = action === "edit",
    allocation = ["deposit", "withdraw", "correct"].includes(action),
    definition = ["create", "edit", "duplicate"].includes(action);
  const dialog = useRef<HTMLDialogElement>(null);
  const write = useWrite();
  const {
    register,
    watch,
    handleSubmit,
    formState: { errors },
  } = useForm<Record<string, string>>({ shouldUnregister: true });
  const monthly =
    (watch("period") ?? (card?.monthly === false ? "custom" : "monthly")) === "monthly";
  const category = (watch("scope") ?? (card?.categoryId ? "category" : "overall")) === "category";
  const code = watch("currency") || card?.currency || currency;
  const title = label(action === "create" || editing ? action + kind : action);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const field = (key: string, value = "", type = "text", required = true, locked = false) => (
    <label>
      {label(key)}
      <input
        type={type}
        defaultValue={value}
        readOnly={locked}
        placeholder={type === "text" ? label(key + "Hint") : undefined}
        maxLength={key === "name" ? 80 : 100}
        required={required}
        {...register(key, { required })}
      />
    </label>
  );
  const amount = (key: string, value = "", required = true) => (
    <label>
      {label(key)}
      <input
        inputMode="decimal"
        placeholder="1500.00"
        defaultValue={value}
        required={required}
        {...register(key, {
          required,
          validate: (s) =>
            (!s && !required) || (numeric.safeParse(s).success && (!required || /[1-9]/.test(s))),
        })}
      />
    </label>
  );
  function choice(key: string, values: string[], value: string, locked = false) {
    return (
      <label>
        {label(key)}
        <select {...register(key)} defaultValue={value}>
          {values
            .filter((v) => !locked || v === value)
            .map((v) => (
              <option key={v} value={v}>
                {label(v)}
              </option>
            ))}
        </select>
      </label>
    );
  }
  function submit(v: Record<string, string>) {
    let path = "/" + kind + (card ? "/" + card.id : "");
    let body: Record<string, unknown> = {};
    if (definition) {
      body = {
        name: v.name.trim(),
        notes: v.notes || null,
        color: v.color,
        currency: v.currency.toUpperCase(),
        accountId: v.accountId || null,
        notify: !!v.notify,
      };
      if (budget)
        Object.assign(body, {
          amount: v.amount,
          threshold: Number(v.threshold),
          categoryId: category ? v.categoryId : null,
          start: monthly ? v.month + "-01" : v.start,
          end: monthly ? null : v.end,
          rollover: monthly && !!v.rollover,
          current: !!v.current,
        });
      else
        Object.assign(body, {
          target: v.target,
          category: v.category,
          deadline: v.deadline || null,
          priority: v.priority,
          planned: v.planned || "0",
          initial: v.initial || "0",
        });
      if (action === "duplicate") path += "/duplicate";
    } else if (allocation) {
      body = {
        day: v.day,
        amount: v.amount,
        withdrawal: entry?.withdrawal ?? action === "withdraw",
        notes: v.notes || null,
        reference: v.reference || null,
      };
      path += "/contributions" + (entry ? "/" + entry.id : "");
    } else path += "/" + action;
    write.mutate(
      { path, method: editing || entry ? "PATCH" : "POST", body },
      { onSuccess: (result) => saved(result.id) },
    );
  }
  const problem = write.error?.message;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="form-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!write.isPending) close();
      }}
    >
      <header>
        <h2 id="form-title">{title}</h2>
        <button aria-label={t("ledger.close")} disabled={write.isPending} onClick={close}>
          <X />
        </button>
      </header>
      <form onSubmit={handleSubmit(submit)}>
        {!budget && <p>{label("virtual")}</p>}
        {definition && (
          <>
            {field("name", card?.name)}
            {field("currency", card?.currency ?? currency, "text", true, editing)}
            <label>
              {label("account")}
              <select {...register("accountId")} defaultValue={card?.accountId ?? ""}>
                {(!budget || !editing || !card?.accountId) && (
                  <option value="">{label(budget ? "allAccounts" : "none")}</option>
                )}
                {data?.accounts
                  .filter((a) =>
                    budget && editing
                      ? a.id === card?.accountId
                      : a.isActive && a.currency === code.toUpperCase(),
                  )
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} · {a.currency}
                    </option>
                  ))}
              </select>
            </label>
            {budget ? (
              <>
                {choice(
                  "scope",
                  ["overall", "category"],
                  category ? "category" : "overall",
                  editing,
                )}
                {category && (
                  <label>
                    {label("category")}
                    <select
                      required
                      {...register("categoryId")}
                      defaultValue={card?.categoryId ?? ""}
                    >
                      {!editing && <option value="">{label("choose")}</option>}
                      {data?.categories
                        .filter(
                          (c) =>
                            c.type === "expense" &&
                            (editing ? c.id === card?.categoryId : c.isActive),
                        )
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {name(c)}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {choice("period", ["monthly", "custom"], monthly ? "monthly" : "custom", editing)}
                {monthly ? (
                  field("month", (card?.origin ?? today).slice(0, 7), "month", true, editing)
                ) : (
                  <>
                    {field("start", card?.start ?? today, "date", true, editing)}
                    {field("end", card?.end ?? "", "date", true, editing)}
                  </>
                )}
                {amount("amount", card?.base)}
                <label>
                  {label("threshold")}
                  <input
                    type="number"
                    required
                    min={1}
                    max={99}
                    defaultValue={card?.threshold ?? 80}
                    placeholder="80"
                    {...register("threshold")}
                  />
                </label>
                {monthly && (
                  <label className="check">
                    <input
                      type="checkbox"
                      defaultChecked={card?.rollover}
                      {...register("rollover")}
                    />
                    {label("rollover")}
                  </label>
                )}
                {editing && monthly && (
                  <label className="check">
                    <input type="checkbox" {...register("current")} />
                    {label("current")}
                  </label>
                )}
                {editing && <p>{label(monthly ? "prospective" : "oneTime")}</p>}
              </>
            ) : (
              <>
                {choice("category", categories, card?.category ?? "emergency")}
                {amount("target", card?.limit)}
                {!editing && amount("initial", "", false)}
                {amount("planned", card?.planned, false)}
                {field("deadline", card?.end ?? "", "date", false)}
                {choice("priority", ["LOW", "NORMAL", "HIGH"], card?.priority ?? "NORMAL")}
                {editing && <p>{label("editTarget")}</p>}
              </>
            )}
            <label>
              {label("color")}
              <input type="color" defaultValue={card?.color ?? "#197252"} {...register("color")} />
            </label>
            <label className="check">
              <input
                type="checkbox"
                defaultChecked={card?.notify ?? true}
                {...register("notify")}
              />
              {label("notify")}
            </label>
          </>
        )}
        {allocation && (
          <>
            {amount("amount", entry?.amount)}
            <label>
              {label("day")}
              <input
                type="date"
                required
                max={today}
                defaultValue={entry?.day ?? today}
                {...register("day")}
              />
            </label>
            {field("reference", entry?.reference ?? "", "text", false)}
          </>
        )}
        {(definition || allocation) && (
          <label className="wide">
            {label("notes")}
            <textarea
              maxLength={500}
              placeholder={label("notesHint")}
              defaultValue={entry?.notes ?? (definition ? (card?.notes ?? "") : "")}
              {...register("notes")}
            />
          </label>
        )}
        {((!definition && !allocation) ||
          action === "withdraw" ||
          action === "correct" ||
          (editing && (!!watch("current") || (budget && !monthly)))) && (
          <label className="wide check">
            <input type="checkbox" required />
            {label("confirm")} · {card?.name}
          </label>
        )}
        {(error || write.isError || Object.keys(errors).length > 0) && (
          <p role="alert">
            {problem &&
            ["DATES", "INSUFFICIENT", "CONFLICT", "INVALID_ACCOUNT", "INVALID_CATEGORY"].includes(
              problem,
            )
              ? label(problem)
              : label("invalid")}
          </p>
        )}
        <footer>
          <button type="button" disabled={write.isPending} onClick={close}>
            {t("profile.cancel")}
          </button>
          <button className="primary" disabled={write.isPending || !data}>
            {write.isPending ? t("auth.loading") : t("ledger.save")}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
