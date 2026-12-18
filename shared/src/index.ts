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

export type PlanKind = "budgets" | "goals";
export interface PlanPoint {
  day: string;
  value: string;
  base: string;
  carry: string;
  limit: string;
  remaining: string;
  over: string;
}
export interface PlanEntry {
  id: string;
  day: string;
  amount: string;
  notes: string | null;
  withdrawal: boolean;
  reference?: string | null;
  correctedAt?: string | null;
}
export interface PlanCard {
  id: string;
  name: string;
  currency: string;
  accountId: string | null;
  categoryId: string | null;
  category: string;
  color: string;
  notes: string | null;
  notify: boolean;
  origin: string;
  start: string;
  end: string | null;
  monthly: boolean;
  rollover: boolean;
  threshold: number;
  priority: string;
  planned: string;
  status: string;
  indicator: string;
  days: number | null;
  archived: boolean;
  paused: boolean;
  base: string;
  limit: string;
  carry: string;
  value: string;
  net: string;
  remaining: string;
  percent: string;
  over: string;
  required: string | null;
  average: string | null;
  estimate: string | null;
  gap: string | null;
  projected: string | null;
  elapsed: number;
  history: PlanPoint[];
  series: PlanPoint[];
}
export interface PlanPage {
  today: string;
  currency: string;
  items: PlanCard[];
  total: number;
  currencies: string[];
  summary: {
    limit: string;
    value: string;
    remaining: string;
    percent: string;
    active: number;
    near: number;
    exceeded: number;
    completed: number;
    scope: string;
  };
}
