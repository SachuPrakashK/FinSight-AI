import { memo, useState } from "react";
import Chart from "react-apexcharts/core";
import "apexcharts/area";
import "apexcharts/bar";
import "apexcharts/donut";
import "apexcharts/features/legend";
import "apexcharts/features/keyboard";
import type { Activity } from "@finsight/shared";
import type { WidgetProps } from "./Summary";
import { options, palette } from "./chart-options";
import type { Format } from "./format";

type Series = { name: string; values: (string | null)[]; color: string };
interface PlotProps {
  format: Format;
  points: Activity[];
  monthly: boolean;
  series: Series[];
  bars?: boolean;
  comparison?: Activity[];
}
function Plot({ format, points, monthly, series, bars = false, comparison }: PlotProps) {
  if (!series.some((item) => item.values.some((value) => value !== null && value !== "0.0000")))
    return <p className="quiet">{format.label("empty")}</p>;
  const labels = points.map((point) => format.tick(point.date, monthly));
  const chartSeries = series.map((item) => ({
    name: item.name,
    data: item.values.map((value) => (value === null ? null : Number(value))),
  }));
  const settings = options(format);
  settings.colors = series.map((item) => item.color);
  settings.xaxis = {
    categories: labels,
    tickAmount: Math.min(labels.length, 4),
    labels: { hideOverlappingLabels: true, rotate: 0, trim: false, style: { fontSize: "10px" } },
  };
  settings.markers = { size: points.length === 1 ? 5 : 0 };
  settings.tooltip = {
    shared: true,
    intersect: false,
    y: {
      formatter: (amount, context) => {
        if (!context) return amount === null ? "—" : format.money(amount);
        const value = series[context.seriesIndex]?.values[context.dataPointIndex];
        return value ? format.money(value) : "—";
      },
    },
  };
  if (bars) {
    settings.stroke = { width: 0 };
    settings.fill = { opacity: 1 };
    settings.plotOptions = { bar: { borderRadius: 3, columnWidth: "62%" } };
  }
  return (
    <>
      <Chart
        type={bars ? "bar" : "area"}
        height={bars ? 238 : 280}
        options={settings}
        series={chartSeries}
      />
      <details>
        <summary>{format.label("table")}</summary>
        <div className="values">
          {points.map((point, index) => (
            <div key={point.date}>
              <strong>{monthly ? labels[index] : format.date(point.date)}</strong>
              {series.map((item, i) => {
                const value = item.values[index];
                const prior = i === 1 && comparison?.[index];
                return (
                  <span key={item.name}>
                    {item.name} {prior && format.tick(prior.date, true)}{" "}
                    {value ? format.money(value) : "—"}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </details>
    </>
  );
}
function Donut({ data, format }: WidgetProps) {
  const { categories } = data;
  if (categories.some((c) => Number(c.amount) < 0))
    return (
      <ul>
        {categories.map((c, i) => (
          <li key={i}>
            {format.category(c.category)} · {format.money(c.amount)}
          </li>
        ))}
      </ul>
    );
  if (!categories.length || !data.peak) return <p className="quiet">{format.label("empty")}</p>;
  const colors = categories.map((row, index) => {
    const color = row.category?.color;
    return color && /^#[0-9a-f]{6}$/i.test(color) ? color : palette[index % palette.length];
  });
  const base = options(format);
  return (
    <div className="donut">
      <Chart
        type="donut"
        height={210}
        series={categories.map((row) => Number(row.amount))}
        options={{
          chart: base.chart,
          colors,
          legend: { show: false },
          dataLabels: { enabled: false },
          stroke: { width: 2 },
          labels: categories.map((row) => format.category(row.category).replace(/[<>&]/g, " ")),
          plotOptions: { pie: { donut: { size: "74%" } } },
          tooltip: {
            y: {
              formatter: (amount, ctx) =>
                amount === null
                  ? "—"
                  : format.money(categories[ctx?.seriesIndex ?? -1]?.amount ?? amount),
            },
          },
        }}
      />
      <strong>
        {format.label("expense")} · {format.money(data.totals.expense)}
      </strong>
      <ul tabIndex={0} aria-label={format.label("breakdown")}>
        {categories.map((row, index) => (
          <li key={index}>
            <i style={{ backgroundColor: colors[index] }} />
            {format.category(row.category)}
            <span>
              {format.money(row.amount)} · {row.share}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
function Daily({ data, format }: WidgetProps) {
  const [offset, setOffset] = useState(0);
  const end = data.daily.length - offset;
  const days = data.daily.slice(Math.max(0, end - 31), end);
  return (
    <section className="panel daily">
      <h2>
        {format.label("daily")} · {data.currency}
      </h2>
      {data.daily.length > 31 && (
        <div className="pager">
          <button disabled={end <= 31} onClick={() => setOffset(offset + 31)}>
            ‹ {format.label("prior")}
          </button>
          <button disabled={!offset} onClick={() => setOffset(offset - 31)}>
            {format.label("next")} ›
          </button>
        </div>
      )}
      <p>
        {format.date(days[0].date)} – {format.date(days[days.length - 1].date)}
      </p>
      <Plot
        format={format}
        points={days}
        monthly={false}
        bars
        series={[
          {
            name: format.label("expense"),
            values: days.map((row) => row.expense),
            color: palette[1],
          },
        ]}
      />
    </section>
  );
}
function Charts({ data, format }: WidgetProps) {
  const { label, money, tick } = format;
  const monthly = data.daily.length > 62;
  const points = monthly ? data.monthly : data.daily;
  const monthlySeries: Series[] = [
    { name: label("expense"), values: data.monthly.map((p) => p.expense), color: palette[2] },
  ];
  if (data.previous && data.priorMonthly.length === data.monthly.length)
    monthlySeries.push({
      name: label("prior"),
      values: data.monthly.map((_, i) => data.priorMonthly[i]?.expense ?? null),
      color: "#a5b8db",
    });
  return (
    <>
      <section className="panel flow">
        <h2>
          {label("flow")} · {data.currency}
        </h2>
        <Plot
          format={format}
          points={points}
          monthly={monthly}
          series={[
            { name: label("income"), values: points.map((p) => p.income), color: palette[0] },
            { name: label("expense"), values: points.map((p) => p.expense), color: palette[1] },
          ]}
        />
      </section>
      <section className="panel breakdown">
        <h2>
          {label("breakdown")} · {data.currency}
        </h2>
        <Donut data={data} format={format} />
      </section>
      <section className="panel monthly">
        <h2>
          {label("monthly")} · {data.currency}
        </h2>
        {data.peak && data.average && (
          <p>
            {label("peak")} · {tick(data.peak.date, true)} {money(data.peak.expense)} ·{" "}
            {label("average")} {money(data.average)}
          </p>
        )}
        <Plot
          format={format}
          points={data.monthly}
          monthly
          bars
          series={monthlySeries}
          comparison={data.priorMonthly}
        />
      </section>
      <section className="panel savings">
        <h2>
          {label("trend")} · {data.currency}
        </h2>
        <Plot
          format={format}
          points={points}
          monthly={monthly}
          series={[{ name: label("net"), values: points.map((p) => p.net), color: palette[3] }]}
        />
      </section>
      <Daily key={data.range.start + data.range.end} data={data} format={format} />
    </>
  );
}
export default memo(Charts);
