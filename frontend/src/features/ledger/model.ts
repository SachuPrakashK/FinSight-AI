import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useAuth } from "../auth/AuthProvider";
import { request } from "../auth/api";
export interface Named {
  id: string;
  name: string;
  isActive: boolean;
  icon?: string;
  color?: string;
}
export interface Account extends Named {
  accountType: string;
  currency: string;
  currentBalance: string;
  openingBalance: string;
  institution?: string;
  description?: string;
}
export interface Category extends Named {
  type: string;
  parentId?: string;
  translationKey?: string;
  isDefault: boolean;
}
export interface Catalog {
  accounts: Account[];
  categories: Category[];
  tags: Named[];
  usage: { id: string; count: number }[];
  positions: { currency: string; assets: string; liabilities: string; net: string }[];
}
export interface Row {
  id: string;
  type: string;
  accountId: string;
  destinationId?: string;
  categoryId?: string;
  originalId?: string;
  description: string;
  merchant?: string;
  notes?: string;
  amount: string;
  fee: string;
  currency: string;
  payment: string;
  tags: string[];
  splits: { amount: string; categoryId: string }[];
  transactionDate: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  externalId?: string;
  attachments: { id: string; mime: string }[];
}
export interface Page {
  rows: Row[];
  total: number;
  zone: string;
}
export const payments = ["cash", "upi", "debit", "credit_card", "bankPayment", "wallet", "other"];
export const types = ["expense", "income", "transfer", "split", "refund", "increase", "decrease"];
export const accounts = [
  "savings",
  "current",
  "bank",
  "cash",
  "wallet",
  "credit_card",
  "investment",
  "loan",
  "other",
];
export function localDate(zone: string, date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: zone }).format(date);
}
export function useLabels() {
  const { t, i18n } = useTranslation();
  const label = (key: string) =>
    t("ledger." + key, {
      defaultValue: t("finance." + key, { defaultValue: t("ledger.invalid") }),
    });
  const name = (c?: Category) =>
    !c
      ? label("uncategorized")
      : c.isDefault
        ? t("builtIn." + (c.translationKey ?? c.name), { defaultValue: c.name })
        : c.name;
  const money = (amount: string, currency: string) =>
    (
      new Intl.NumberFormat(i18n.language, {
        style: "currency",
        currency,
        maximumFractionDigits: 4,
      }).format as unknown as (s: string) => string
    )(amount);
  return { t, label, name, money, locale: i18n.language };
}
export function useLedger<T>(path: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["ledger", user?.id, path],
    queryFn: () => request<T>("/ledger/" + path),
    retry: false,
  });
}
export function useWrite() {
  const cache = useQueryClient();
  const pending = useRef({ input: "", key: "" });
  return useMutation({
    mutationFn: ({
      path,
      body = {},
      method = "POST",
    }: {
      path: string;
      body?: unknown;
      method?: "POST" | "PATCH" | "DELETE";
    }) => {
      const input = JSON.stringify([path, method, body]);
      if (input !== pending.current.input) pending.current = { input, key: crypto.randomUUID() };
      return request<{ id: string; count: number }>(path, body, method, pending.current.key);
    },
    onSuccess: async () => {
      pending.current.input = "";
      window.dispatchEvent(new Event("ledger-saved"));
      await Promise.all(
        ["dashboard", "ledger", "notifications", "planning"].map((key) =>
          cache.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
}
