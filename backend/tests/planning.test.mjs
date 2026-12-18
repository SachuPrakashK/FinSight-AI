import test from "node:test";
import assert from "node:assert/strict";
import { budgetCard, goalCard, D } from "../dist/planning/calculations.js";
const flow = (day, amount) => ({ day, amount: new D(amount) });
const budget = {
  start: "2023-12-01",
  revisions: [{ amount: "100", threshold: 80, rollover: true }],
};
const today = "2024-02-29";
test("Positive carry crosses a year and an idle month, with no debt or bonus from negative net spending", () => {
  for (const [amount, expected] of [
    ["100.0001", "100.0000"],
    ["99.9999", "100.0001"],
    ["-25", "200.0000"],
  ]) {
    const result = budgetCard(budget, [flow(budget.start, amount)], today, today, true);
    assert.equal(result.carry, expected);
    assert.equal(result.series.length, 29);
  }
});
test("Custom window includes both endpoints and compares thresholds at full precision", () => {
  const custom = { ...budget, start: "2024-02-28", end: today };
  for (const [amount, status] of [
    ["69.9999", "healthy"],
    ["70", "near"],
    ["90", "full"],
    ["90.0001", "exceeded"],
  ]) {
    const result = budgetCard(
      custom,
      [flow("2024-02-27", 40), flow(custom.start, 10), flow(today, amount), flow("2024-03-01", 60)],
      today,
      today,
    );
    assert.equal(result.status, status);
  }
});
test("Savings requirement rounds up, omits expired deadlines, and counts idle months", () => {
  const goal = { target: "100", planned: "10", deadline: "2024-04-01" };
  const empty = goalCard(goal, [], today);
  assert.equal(empty.required, "33.3334");
  assert.equal(empty.estimate, null);
  assert.equal(goalCard({ ...goal, deadline: null }, [], today).required, null);
  assert.equal(goalCard({ ...goal, deadline: "2024-02-28" }, [], today).required, null);
  assert.equal(
    goalCard({ ...goal, deadline: null }, [flow(budget.start, "60")], today).estimate,
    null,
  );
  const actual = goalCard(goal, [flow(budget.start, "60")], today);
  assert.equal(actual.average, "20.0000");
  assert.equal(actual.estimate, "2024-04-30");
});
