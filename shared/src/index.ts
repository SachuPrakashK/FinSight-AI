export interface ApiError {
  error: {
    code: string;
    message?: string;
  };
}

export interface HealthResponse {
  status: "ok";
  service: "finsight-api";
}
export type Period =
  "today" | "week" | "month" | "lastMonth" | "three" | "six" | "year" | "lastYear" | "custom";
export interface DashboardFilters {
  period: Period;
  currency?: string;
  account?: string;
  start?: string;
  end?: string;
}
export interface DateSpan {
  start: string;
  end: string;
}
export interface Totals {
  income: string;
  expense: string;
  net: string;
  rate: string | null;
}
export interface Activity extends Omit<Totals, "rate"> {
  date: string;
}
export interface CategoryLabel {
  translationKey?: string | null;
  name: string;
  isDefault: boolean;
  icon: string | null;
  color: string | null;
}
export interface CategorySpend {
  category: CategoryLabel | null;
  amount: string;
  share: string;
  previous: string | null;
}
export interface AccountOption {
  id: string;
  name: string;
  currency: string;
}
export interface Balance extends AccountOption {
  accountType: string;
  balance: string;
  weight: string;
}
export interface RecentTransaction {
  id: string;
  description: string;
  date: string;
  type: string;
  amount: string;
  currency: string;
  account: string;
  category: CategoryLabel | null;
}
export interface Dashboard {
  currency: string;
  timezone: string;
  today: string;
  range: DateSpan;
  comparison: DateSpan;
  options: AccountOption[];
  accounts: Balance[];
  balance: string;
  balanceChange: string | null;
  totals: Totals;
  previous: Totals | null;
  change: Record<"income" | "expense" | "net" | "rate", string | null>;
  daily: Activity[];
  monthly: Activity[];
  priorMonthly: Activity[];
  peak: Activity | null;
  average: string | null;
  categories: CategorySpend[];
  recent: RecentTransaction[];
  insights: ("surplus" | "deficit" | "spendingUp" | "spendingDown" | "rateUp" | "leader")[];
}
