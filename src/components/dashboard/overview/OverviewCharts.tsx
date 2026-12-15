"use client";

import React, { useMemo, useState } from "react";
import { BarChart3, PieChart, TrendingUp } from "lucide-react";
import { DEFAULT_CURRENCY, formatCurrency } from "@/lib/currency";
import type { Category, Order, Product } from "@/types/database";

export type AnalyticsRange = "TODAY" | "WEEK" | "MONTH";

interface OverviewChartsProps {
  orders: Order[];
  products: Product[];
  categories: Category[];
  range: AnalyticsRange;
  todayIso: string;
  currency?: string;
}

const CHART_COLORS = [
  "#55A9E6", // Strong Sky Blue
  "#286C9F", // Deep Sky Accent
  "#83C5F2", // Light Sky Blue
  "#C98268", // Warm Terracotta (accent)
  "#7C9EB8", // Cool Steel Blue
];

function getOrderDay(order: Order): string {
  return order.createdAt.slice(0, 10);
}

export function filterOrdersByRange(
  orders: Order[],
  range: AnalyticsRange,
  todayIso: string
): Order[] {
  const anchorMs = new Date(`${todayIso}T00:00:00Z`).getTime();
  if (range === "TODAY") {
    return orders.filter((o) => getOrderDay(o) === todayIso);
  }
  if (range === "WEEK") {
    const startDate = new Date(anchorMs - 6 * 86400000)
      .toISOString()
      .slice(0, 10);
    return orders.filter((o) => {
      const day = getOrderDay(o);
      return day >= startDate && day <= todayIso;
    });
  }
  const monthStart = new Date(anchorMs - 29 * 86400000)
    .toISOString()
    .slice(0, 10);
  return orders.filter((o) => getOrderDay(o) >= monthStart);
}

export function OverviewCharts({
  orders,
  products,
  categories,
  range,
  todayIso,
  currency = DEFAULT_CURRENCY,
}: OverviewChartsProps) {
  const [hoveredBar, setHoveredBar] = useState<number | null>(null);
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);

  const filteredOrders = useMemo(
    () => filterOrdersByRange(orders, range, todayIso),
    [orders, range, todayIso]
  );

  // 1. Sales distribution by category (Donut)
  const categoryDistribution = useMemo(() => {
    const productMap = new Map(products.map((p) => [p.id, p]));
    const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
    const totals = new Map<string, number>();

    for (const order of filteredOrders) {
      for (const item of order.items) {
        const product = item.productId ? productMap.get(item.productId) : undefined;
        const catName = product
          ? (categoryMap.get(product.categoryId) ?? "Other")
          : "Custom & Other";
        totals.set(catName, (totals.get(catName) ?? 0) + item.lineTotal);
      }
    }

    const entries = Array.from(totals.entries())
      .map(([name, amount], idx) => ({
        name,
        amount,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }))
      .sort((a, b) => b.amount - a.amount);

    const grandTotal = entries.reduce((sum, e) => sum + e.amount, 0);
    return { entries, grandTotal };
  }, [filteredOrders, products, categories]);

  // 2. Order volume buckets (Bar Chart)
  const barBuckets = useMemo(() => {
    if (range === "TODAY") {
      const slots = [
        { label: "Morning", count: 0, revenue: 0 },
        { label: "Midday", count: 0, revenue: 0 },
        { label: "Afternoon", count: 0, revenue: 0 },
        { label: "Evening", count: 0, revenue: 0 },
      ];
      for (const order of filteredOrders) {
        const hour = Number.parseInt(order.createdAt.slice(11, 13), 10);
        const idx = hour < 10 ? 0 : hour < 14 ? 1 : hour < 18 ? 2 : 3;
        slots[idx].count += 1;
        slots[idx].revenue += order.totalAmount;
      }
      return slots;
    }

    if (range === "WEEK") {
      const anchorMs = new Date(`${todayIso}T00:00:00Z`).getTime();
      const days = Array.from({ length: 6 }, (_, i) => {
        const d = new Date(anchorMs - (5 - i) * 86400000);
        const key = d.toISOString().slice(0, 10);
        const label = d.toLocaleDateString("en-IN", {
          month: "short",
          day: "2-digit",
          timeZone: "Asia/Kolkata",
        });
        return { label, key, count: 0, revenue: 0 };
      });
      for (const order of filteredOrders) {
        const d = getOrderDay(order);
        const bucket = days.find((b) => b.key === d);
        if (bucket) {
          bucket.count += 1;
          bucket.revenue += order.totalAmount;
        }
      }
      return days;
    }

    // MONTH: group by calendar week / day labels present
    const buckets = [
      { label: "Wk 1", count: 0, revenue: 0 },
      { label: "Wk 2", count: 0, revenue: 0 },
      { label: "Wk 3", count: 0, revenue: 0 },
      { label: "Wk 4", count: 0, revenue: 0 },
    ];
    for (const order of filteredOrders) {
      const dayNum = Number.parseInt(order.createdAt.slice(8, 10), 10);
      const idx =
        dayNum <= 7 ? 0 : dayNum <= 14 ? 1 : dayNum <= 21 ? 2 : 3;
      buckets[idx].count += 1;
      buckets[idx].revenue += order.totalAmount;
    }
    return buckets;
  }, [filteredOrders, range, todayIso]);

  const maxBarCount = Math.max(1, ...barBuckets.map((b) => b.count));

  // 3. Revenue Performance Series (Area / Line Chart)
  const revenueSeries = useMemo(() => {
    let running = 0;
    return barBuckets.map((b) => {
      running += b.revenue;
      return {
        label: b.label,
        revenue: b.revenue,
        cumulative: running,
      };
    });
  }, [barBuckets]);

  const maxRev = Math.max(1, ...revenueSeries.map((r) => r.cumulative));
  const svgWidth = 340;
  const svgHeight = 154;
  const padX = 28;
  const padY = 18;

  const linePoints = revenueSeries.map((pt, idx) => {
    const x =
      revenueSeries.length <= 1
        ? svgWidth / 2
        : padX +
          (idx / (revenueSeries.length - 1)) * (svgWidth - padX * 2);
    const y =
      svgHeight -
      padY -
      (pt.cumulative / maxRev) * (svgHeight - padY * 2);
    return { x, y, ...pt };
  });

  const polylineStr = linePoints.map((p) => `${p.x},${p.y}`).join(" ");
  const areaStr =
    linePoints.length > 0
      ? `${linePoints[0].x},${svgHeight - padY} ${polylineStr} ${
          linePoints[linePoints.length - 1].x
        },${svgHeight - padY}`
      : "";

  // Donut stroke-dasharray geometry
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const donutSegments = categoryDistribution.entries.reduce<
    {
      name: string;
      amount: number;
      color: string;
      dash: number;
      offset: number;
      pct: number;
    }[]
  >((acc, entry) => {
    const pct =
      categoryDistribution.grandTotal > 0
        ? entry.amount / categoryDistribution.grandTotal
        : 0;
    const dash = pct * circumference;
    const previousTotalDash = acc.reduce((sum, seg) => sum + seg.dash, 0);
    acc.push({
      ...entry,
      dash,
      offset: -previousTotalDash,
      pct: Math.round(pct * 100),
    });
    return acc;
  }, []);

  const totalRangeRevenue = filteredOrders.reduce(
    (sum, o) => sum + o.totalAmount,
    0
  );

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
      {/* 1. Sales Distribution Donut Chart */}
      <div className="flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-serif text-base font-semibold text-ink">
              Sales Distribution
            </h3>
            <p className="text-[11px] text-ink-muted">
              By menu category · Live DB
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-border bg-sky-soft text-sky-text">
            <PieChart className="h-4 w-4" />
          </div>
        </div>

        {categoryDistribution.entries.length === 0 ? (
          <div className="flex min-h-48 flex-1 items-center justify-center rounded-xl border border-dashed border-border-subtle bg-canvas/60 px-4 text-center text-xs text-ink-muted">
            No sales recorded in this timeframe yet.
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-between gap-4">
            <div className="relative h-32 w-32 shrink-0">
              <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="var(--bg-surface-muted)"
                  strokeWidth="16"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.name}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={`${seg.dash} ${circumference}`}
                    strokeDashoffset={seg.offset}
                    strokeLinecap="butt"
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[10px] uppercase tracking-wider text-ink-muted">
                  Items
                </span>
                <span className="font-serif text-base font-semibold text-ink">
                  {formatCurrency(categoryDistribution.grandTotal, currency)}
                </span>
              </div>
            </div>

            <div className="w-full min-w-0 space-y-2">
              {donutSegments.map((seg) => (
                <div
                  key={seg.name}
                  className="flex min-w-0 items-center justify-between gap-3 text-xs"
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-ink">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate" title={seg.name}>
                      {seg.name}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums text-sky-text">
                    {seg.pct}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Weekly / Timeframe Order Bar Chart */}
      <div className="flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-serif text-base font-semibold text-ink">
              Order Activity
            </h3>
            <p className="text-[11px] text-ink-muted">
              {filteredOrders.length} orders in range · Live DB
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-border bg-sky-soft text-sky-text">
            <BarChart3 className="h-4 w-4" />
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between gap-3">
          <div className="flex h-40 w-full min-w-0 items-end justify-between gap-1.5 pt-2 sm:gap-2">
            {barBuckets.map((bucket, idx) => {
              const pct = Math.max(
                bucket.count > 0 ? 18 : 6,
                Math.round((bucket.count / maxBarCount) * 100)
              );
              const isHovered = hoveredBar === idx;
              return (
                <div
                  key={bucket.label}
                  onMouseEnter={() => setHoveredBar(idx)}
                  onMouseLeave={() => setHoveredBar(null)}
                  className="flex min-w-0 flex-1 cursor-pointer flex-col items-center gap-1.5"
                >
                  <div
                    className={`flex h-32 w-full items-end justify-center rounded-xl p-1 transition ${
                      isHovered ? "bg-surface-muted" : "bg-canvas"
                    }`}
                  >
                    <div
                      className={`w-full rounded-lg transition-all duration-300 ${
                        bucket.count > 0
                          ? "bg-[#55A9E6] hover:bg-[#286C9F]"
                          : "bg-border-subtle"
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="w-full truncate text-center text-[10px] font-medium text-ink-muted">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex min-h-[30px] items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-[11px] text-ink-muted">
            {hoveredBar !== null && barBuckets[hoveredBar] ? (
              <>
                <span className="font-medium text-ink">
                  {barBuckets[hoveredBar].label}
                </span>
                <span className="font-semibold text-sky-text">
                  {barBuckets[hoveredBar].count} order
                  {barBuckets[hoveredBar].count === 1 ? "" : "s"} ·{" "}
                  {formatCurrency(barBuckets[hoveredBar].revenue, currency)}
                </span>
              </>
            ) : (
              <span>Hover a bar to inspect period orders</span>
            )}
          </div>
        </div>
      </div>

      {/* 3. Revenue Performance Chart */}
      <div className="flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-border-subtle bg-surface p-5 shadow-xs md:col-span-2 xl:col-span-1">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-serif text-base font-semibold text-ink">
              Revenue Performance
            </h3>
            <p className="text-[11px] text-ink-muted">
              Cumulative {formatCurrency(totalRangeRevenue, currency)} · Live DB
            </p>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-border bg-sky-soft text-sky-text">
            <TrendingUp className="h-4 w-4" />
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between gap-3">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="h-40 w-full"
          >
            <defs>
              <linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#83C5F2" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#83C5F2" stopOpacity="0.03" />
              </linearGradient>
            </defs>

            {/* Subtle horizontal guide lines */}
            {[0.25, 0.5, 0.75].map((ratio) => {
              const y = padY + ratio * (svgHeight - padY * 2);
              return (
                <line
                  key={ratio}
                  x1={padX}
                  x2={svgWidth - padX}
                  y1={y}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeDasharray="3 4"
                />
              );
            })}

            {areaStr && <polygon points={areaStr} fill="url(#revAreaGrad)" />}
            {polylineStr && (
              <polyline
                fill="none"
                stroke="#286C9F"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={polylineStr}
              />
            )}

            {linePoints.map((pt, idx) => (
              <g
                key={pt.label}
                onMouseEnter={() => setHoveredPoint(idx)}
                onMouseLeave={() => setHoveredPoint(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={hoveredPoint === idx ? 6 : 4}
                  fill="#FFFFFF"
                  stroke="#55A9E6"
                  strokeWidth="2.5"
                />
                <text
                  x={pt.x}
                  y={svgHeight - 3}
                  textAnchor="middle"
                  fontSize="9"
                  fill="var(--text-secondary)"
                >
                  {pt.label}
                </text>
              </g>
            ))}
          </svg>

          <div className="flex min-h-[30px] items-center justify-between rounded-xl border border-border-subtle bg-canvas px-3 py-1.5 text-[11px] text-ink-muted">
            {hoveredPoint !== null && linePoints[hoveredPoint] ? (
              <>
                <span className="font-medium text-ink">
                  {linePoints[hoveredPoint].label}
                </span>
                <span className="font-semibold text-sky-text">
                  +{formatCurrency(linePoints[hoveredPoint].revenue, currency)} ·
                  Total{" "}
                  {formatCurrency(linePoints[hoveredPoint].cumulative, currency)}
                </span>
              </>
            ) : (
              <span>Hover a point to inspect cumulative revenue</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
