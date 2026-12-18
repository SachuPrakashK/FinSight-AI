import Chart from "react-apexcharts/core";
import "apexcharts/bar";
import "apexcharts/area";
import "apexcharts/radialBar";
import "apexcharts/features/legend";
import { useState } from "react";
import type { PlanCard, PlanKind, PlanPoint } from "@finsight/shared";
import { useFormat } from "./model";

export default function PlanCharts({
  items,
  kind,
  detail,
}: {
  items: PlanCard[];
  kind: PlanKind;
  detail: boolean;
}) {
  const c = items[0]!,
    budget = kind === "budgets";
  const { label, money, day, pct, locale } = useFormat(c.currency);
  const modes = detail
    ? budget
      ? ["history", "cumulative", "over"]
      : ["progress", "cumulative", "comparison"]
    : budget
      ? ["comparison", "utilization", "remaining"]
      : ["comparison", "progress", "remaining"];
  const [mode, setMode] = useState(modes[0]!);
  const radial = detail && mode === "progress";
  const ratio = mode === "progress" || mode === "utilization";
  const line = mode === "cumulative";
  const points: PlanPoint[] = detail ? (line ? c.series : c.history) : [];
  const names = detail ? points.map((p) => day(p.day)) : items.map((i) => i.name);
  const rows = detail ? points : items;
  const series = ratio
    ? [{ name: label(mode), data: items.map((i) => i.percent) }]
    : mode === "remaining" || mode === "over"
      ? [{ name: label(mode), data: rows.map((p) => p[mode]) }]
      : [
          ...(line
            ? []
            : [
                {
                  name: label(budget ? "budgeted" : detail ? "planned" : "target"),
                  data: rows.map((p) => p.limit),
                },
              ]),
          {
            name: label(budget ? "used" : detail && !line ? "netAllocation" : "allocated"),
            data: rows.map((p) => p.value),
          },
        ];
  const format = (v: string) => (ratio ? pct(v) : money(v));
  return (
    <article className="plan-chart">
      <h2>{label("analytics")}</h2>
      <nav>
        {modes.map((m) => (
          <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
            {label(m)}
          </button>
        ))}
      </nav>
      {radial ? (
        <>
          <Chart
            type="radialBar"
            height={250}
            series={[Math.min(100, Number(c.percent))]}
            options={{
              chart: { animations: { enabled: false } },
              colors: [c.color],
              labels: [label("progress")],
              plotOptions: {
                radialBar: { dataLabels: { value: { formatter: () => pct(c.percent) } } },
              },
            }}
          />
          <p>
            {pct(c.percent)} · {money(c.value)}
          </p>
        </>
      ) : !names.length ? (
        <p>{label("empty")}</p>
      ) : (
        <>
          <Chart
            key={mode}
            type={line ? "area" : "bar"}
            height={300}
            series={series.map((s) => ({ ...s, data: s.data.map(Number) }))}
            options={{
              chart: {
                animations: { enabled: false },
                toolbar: { show: false },
                fontFamily: "inherit",
                zoom: { enabled: false },
              },
              colors: ["#1a775a", "#4964a1"],
              dataLabels: { enabled: false },
              stroke: { width: line ? 2 : 0 },
              legend: { position: "bottom" },
              xaxis: { categories: names, labels: { show: names.length <= 12, trim: true } },
              tooltip: { y: { formatter: (n) => format(String(n)) } },
              yaxis: {
                labels: {
                  formatter: (n) => Intl.NumberFormat(locale, { notation: "compact" }).format(n),
                },
              },
            }}
          />
          <details>
            <summary>{label("values")}</summary>
            {names.map((n, i) => (
              <div className="plan-line" key={i}>
                <strong>{n}</strong>
                {series.map((s) => (
                  <span key={s.name}>
                    {s.name} {format(s.data[i]!)}
                  </span>
                ))}
              </div>
            ))}
          </details>
        </>
      )}
    </article>
  );
}
