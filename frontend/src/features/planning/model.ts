import type { PlanKind, PlanPage } from "@finsight/shared";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthProvider";
import { request } from "../auth/api";
import {
  Wallet,
  Plane,
  GraduationCap,
  House,
  Car,
  Heart,
  Laptop,
  HeartPulse,
  Sun,
  Landmark,
  Target,
  ChartPie,
  Tags,
} from "lucide-react";
export const icons = {
  emergency: Wallet,
  travel: Plane,
  education: GraduationCap,
  home: House,
  vehicle: Car,
  wedding: Heart,
  electronics: Laptop,
  health: HeartPulse,
  retirement: Sun,
  debt: Landmark,
  other: Target,
  overall: ChartPie,
  category: Tags,
};
export const categories = Object.keys(icons).slice(0, -2);
export function usePlanQuery<T = PlanPage>(path: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["planning", user?.id, user?.preferredCurrency, path],
    queryFn: () => request<T>(path),
    enabled,
    retry: false,
  });
}
export function useFormat(currency: string) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.NumberFormat(i18n.language, {
    style: "currency",
    currency,
    maximumFractionDigits: 4,
  });
  const money = (amount: string) => (fmt.format as unknown as (value: string) => string)(amount);
  const label = (key: string) => t("plan." + key);
  const day = (date: string) =>
    new Date(date).toLocaleDateString(i18n.language, { timeZone: "UTC", dateStyle: "medium" });
  const pct = (n: string) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(Number(n)) + "%";
  return { t, label, money, day, pct, locale: i18n.language };
}
export type Action =
  | "create"
  | "edit"
  | "duplicate"
  | "archive"
  | "restore"
  | "pause"
  | "resume"
  | "deposit"
  | "withdraw"
  | "correct";
export type Screen = { kind: PlanKind; today: string; currency: string };
