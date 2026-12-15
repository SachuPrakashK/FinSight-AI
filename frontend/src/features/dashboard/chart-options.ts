import type { ApexOptions } from "apexcharts";
import type { Format } from "./format";
export const palette = [
  "#19815f",
  "#db8050",
  "#587cce",
  "#9770bf",
  "#389aab",
  "#be587e",
  "#888f3e",
  "#795947",
  "#54649c",
  "#61aa7f",
  "#cd9e33",
  "#6f98bc",
];
export function options(format: Format): ApexOptions {
  return {
    chart: {
      fontFamily: "inherit",
      foreColor: "#56675f",
      toolbar: { show: false },
      zoom: { enabled: false },
      animations: {
        enabled: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        speed: 260,
      },
      parentHeightOffset: 0,
    },
    colors: palette,
    stroke: { width: 2.5, curve: "straight" },
    fill: { opacity: 0.15, type: "solid" },
    dataLabels: { enabled: false },
    grid: { borderColor: "#e8eee9", strokeDashArray: 4 },
    legend: { position: "bottom", fontSize: "12px", itemMargin: { horizontal: 8, vertical: 4 } },
    tooltip: { y: { formatter: (amount) => (amount === null ? "—" : format.money(amount)) } },
    yaxis: {
      labels: { formatter: (amount) => format.compact(amount), style: { fontSize: "10px" } },
    },
  };
}
