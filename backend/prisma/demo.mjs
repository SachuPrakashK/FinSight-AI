import { Prisma } from "@prisma/client";
const names = [
  "Salary",
  "Freelance",
  "Interest",
  "Bonus",
  "Refunds",
  "Rent",
  "Groceries",
  "Dining",
  "Transport",
  "Shopping",
  "Utilities",
  "Healthcare",
  "Entertainment",
  "Subscriptions",
  "Internet",
  "Fuel",
  "Education",
  "Insurance",
  "Fitness",
  "Travel",
  "Gifts",
  "Repairs",
  "Mobile",
  "Books",
  "Personal care",
];
const palette = [
  "#258766",
  "#547cc8",
  "#bd7941",
  "#936bc5",
  "#39899e",
  "#b65b76",
  "#6e8a47",
  "#536585",
  "#de8950",
  "#499f87",
];
const specs = [
  ["HDFC Savings", "bank", "32000"],
  ["SBI Savings", "bank", "16000"],
  ["Cash Wallet", "cash", "24000"],
  ["Digital Wallet", "wallet", "24000"],
  ["Credit Card", "credit_card", "0"],
];
// day, category, account, base INR and a sample description
const schedule = [
  [1, "Salary", 0, "76500", "Monthly salary"],
  [2, "Rent", 0, "22500", "Apartment rent • Bengaluru"],
  [3, "Groceries", 0, "4850", "DMart groceries"],
  [4, "Transport", 3, "780", "Namma Metro recharge"],
  [5, "Utilities", 0, "1640", "BESCOM electricity bill"],
  [6, "Dining", 2, "640", "Darshini breakfast"],
  [7, "Subscriptions", 4, "499", "Streaming subscription"],
  [8, "Freelance", 1, "12500", "Design project"],
  [9, "Shopping", 4, "1850", "Myntra order"],
  [11, "Healthcare", 1, "920", "Apollo Pharmacy"],
  [13, "Entertainment", 3, "460", "Cinema tickets"],
  [15, "Internet", 0, "899", "Fibre broadband"],
  [18, "Fuel", 0, "2800", "Petrol refill"],
  [22, "Groceries", 0, "3180", "Local market"],
  [26, "Education", 1, "2200", "Online course"],
];
export function buildDemo(userId, today) {
  if (!/^\d{4}-\d\d-\d\d$/.test(today) || new Date(today).toISOString().slice(0, 10) !== today)
    throw new Error("Invalid DEMO_DATE");
  const [year, month, day] = today.split("-").map(Number);
  const accounts = specs.map(([name, accountType, openingBalance], index) => ({
    id: userId + "-a" + index,
    userId,
    name,
    accountType,
    openingBalance,
    currentBalance: new Prisma.Decimal(openingBalance),
  }));
  const categories = names.map((name, index) => ({
    id: userId + "-c" + index,
    userId,
    name,
    type: index < 5 ? "income" : "expense",
    color: palette[index % palette.length],
    isDefault: true,
  }));
  const transactions = [];
  for (let offset = 12; offset >= 0; offset--) {
    for (const [date, name, index, base, description] of schedule) {
      if (!offset && date > day) continue;
      const category = categories.find((item) => item.name === name);
      const account = accounts[index];
      const variation = (offset * 7 + date * 3) % 19;
      const factor = ["Salary", "Rent", "Subscriptions"].includes(name) ? 100 : 91 + variation;
      const amount = new Prisma.Decimal(base).times(factor).div(100);
      const transactionDate = new Date(Date.UTC(year, month - 1 - offset, date, 6));
      const type = category.type;
      account.currentBalance =
        type === "income"
          ? account.currentBalance.plus(amount)
          : account.currentBalance.minus(amount);
      transactions.push({
        id: userId + "-t" + transactions.length,
        userId,
        accountId: account.id,
        categoryId: category.id,
        description,
        transactionDate,
        type,
        amount,
      });
    }
  }
  return { accounts, categories, transactions };
}
