import { z } from "zod";
import type { DashboardFilters, DateSpan } from "@finsight/shared";

const dayMs = 86400000;
// UTC arithmetic here operates on calendar labels, never on local instants.
export function shift(day: string, days: number) {
  return new Date(Date.parse(day) + days * dayMs).toISOString().slice(0, 10);
}
function monthStart(day: string, offset: number) {
  const date = new Date(day);
  date.setUTCMonth(date.getUTCMonth() + offset, 1);
  return date.toISOString().slice(0, 10);
}
const date = z
  .string()
  .date()
  .min(10)
  .refine((value) => value >= "1900-01-01" && value <= "9998-12-31");
export const filters = z
  .object({
    period: z
      .enum(["today", "week", "month", "lastMonth", "three", "six", "year", "lastYear", "custom"])
      .default("month"),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    account: z.string().trim().min(1).max(128).optional(),
    start: date.optional(),
    end: date.optional(),
  })
  .strict()
  .refine(({ period, start, end }) => {
    if (period !== "custom") return !start && !end;
    return !!start && !!end && start <= end && Date.parse(end) - Date.parse(start) < 366 * dayMs;
  });

export function periods(input: DashboardFilters, today: string) {
  const year = today.slice(0, 4) + "-01-01";
  let start = today,
    end = today;
  let months = 0;
  switch (input.period) {
    case "custom":
      start = input.start!;
      end = input.end!;
      break;
    case "week":
      start = shift(today, -((new Date(today).getUTCDay() + 6) % 7));
      break;
    case "month":
      start = monthStart(today, 0);
      months = 1;
      break;
    case "year":
      start = year;
      months = 12;
      break;
    case "lastYear":
      start = monthStart(year, -12);
      end = shift(year, -1);
      months = 12;
      break;
    case "lastMonth":
    case "three":
    case "six":
      months = { lastMonth: 1, three: 3, six: 6 }[input.period];
      start = monthStart(today, -months);
      end = shift(monthStart(today, 0), -1);
  }
  const length = (Date.parse(end) - Date.parse(start)) / dayMs + 1;
  const comparison: DateSpan = { start: shift(start, -length), end: shift(start, -1) };
  if (months) {
    comparison.start = monthStart(start, -months);
    // Match partial calendar periods through the same day, clipping leap days and short months.
    if (input.period === "month" || input.period === "year") {
      const first = monthStart(end, -months);
      const candidate = first.slice(0, 8) + end.slice(8);
      const last = shift(monthStart(first, 1), -1);
      comparison.end = candidate > last ? last : candidate;
    }
  }
  return { range: { start, end }, comparison };
}
export function localToday(zone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"]
    .map((key) => parts.find((part) => part.type === key)?.value)
    .join("-");
}
