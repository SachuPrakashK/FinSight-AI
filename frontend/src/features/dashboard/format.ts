import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { CategoryLabel } from "@finsight/shared";

export function useFinance(currency: string) {
  const { i18n, t } = useTranslation();
  const language = i18n.resolvedLanguage ?? "en";
  return useMemo(() => {
    const locale = language + "-IN";
    const money = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 4,
    });
    const short = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
    });
    const percent = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 2,
      signDisplay: "exceptZero",
    });
    const fullDate = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
    const month = new Intl.DateTimeFormat(locale, {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    });
    const day = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    // Intl accepts decimal strings directly in current browsers, preserving large amounts.
    const exact = money.format as unknown as (value: string | number) => string;
    const number = percent.format as unknown as (value: string) => string;
    function category(value: CategoryLabel | null) {
      if (!value) return t("finance.uncategorized");
      if (!value.isDefault) return value.name;
      return t("builtIn." + (value.translationKey ?? value.name), { defaultValue: value.name });
    }
    return {
      money: exact,
      compact: short.format,
      number,
      category,
      date: (iso: string) => fullDate.format(new Date(iso)),
      tick: (iso: string, monthly = false) => (monthly ? month : day).format(new Date(iso)),
      label: (key: string) => t("finance." + key),
    };
  }, [currency, language, t]);
}
export type Format = ReturnType<typeof useFinance>;
