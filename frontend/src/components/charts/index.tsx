"use client";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipProps,
} from "recharts";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const S = (n: number) => `var(--series-${n})`;
export interface Series { key: string; label: string; color: string }

export function ChartTooltip({ active, payload, label, format = (v) => String(v), labelFormat }: TooltipProps<number, string> & { format?: (v: number) => string; labelFormat?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[140px] rounded-xl border bg-surface px-3 py-2.5 text-xs shadow-lift">
      {label !== undefined && <p className="mb-1.5 font-semibold text-fg">{labelFormat ? labelFormat(String(label)) : label}</p>}
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-muted"><span className="h-2 w-2 rounded-full" style={{ background: p.color ?? (p.payload as { fill?: string })?.fill }} />{p.name}</span>
          <span className="font-semibold tabular-nums text-fg">{format(Number(p.value))}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items, className }: { items: { label: string; color: string; value?: ReactNode }[]; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted", className)}>
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}{i.value !== undefined && <b className="ml-0.5 text-fg">{i.value}</b>}
        </span>
      ))}
    </div>
  );
}

const axis = { tickLine: false, axisLine: false, tickMargin: 8 } as const;

export function TrendArea({ data, x, series, height = 260, format, yDomain, labelFormat }: {
  data: object[]; x: string; series: Series[]; height?: number; format?: (v: number) => string; yDomain?: [number | string, number | string]; labelFormat?: (l: string) => string;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey={x} {...axis} minTickGap={24} tickFormatter={labelFormat} />
        <YAxis {...axis} domain={yDomain} tickFormatter={format} width={52} />
        <Tooltip content={<ChartTooltip format={format} labelFormat={labelFormat} />} cursor={{ stroke: "var(--chart-axis)", strokeDasharray: "4 4" }} />
        {series.map((s) => (
          <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} fill={`url(#g-${s.key})`}
            activeDot={{ r: 5, strokeWidth: 2, stroke: "rgb(var(--surface))" }} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function TrendLine({ data, x, series, height = 260, format, yDomain }: { data: object[]; x: string; series: Series[]; height?: number; format?: (v: number) => string; yDomain?: [number, number] }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey={x} {...axis} />
        <YAxis {...axis} domain={yDomain} tickFormatter={format} width={48} />
        <Tooltip content={<ChartTooltip format={format} />} cursor={{ stroke: "var(--chart-axis)", strokeDasharray: "4 4" }} />
        {series.map((s) => <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: "rgb(var(--surface))" }} activeDot={{ r: 6 }} />)}
      </LineChart>
    </ResponsiveContainer>
  );
}

export function Bars({ data, x, series, height = 260, format, stacked, layout = "horizontal", barSize }: {
  data: object[]; x: string; series: Series[]; height?: number; format?: (v: number) => string; stacked?: boolean; layout?: "horizontal" | "vertical"; barSize?: number;
}) {
  const vertical = layout === "vertical";
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout={layout} margin={{ top: 8, right: 8, left: vertical ? 4 : 0, bottom: 0 }} barGap={2} barCategoryGap={vertical ? 6 : "22%"}>
        <CartesianGrid vertical={vertical} horizontal={!vertical} strokeDasharray="3 3" />
        {vertical ? <XAxis type="number" {...axis} tickFormatter={format} /> : <XAxis dataKey={x} {...axis} interval={0} />}
        {vertical ? <YAxis type="category" dataKey={x} {...axis} width={96} /> : <YAxis {...axis} tickFormatter={format} width={56} />}
        <Tooltip content={<ChartTooltip format={format} />} />
        {series.map((s, i) => (
          <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} stackId={stacked ? "a" : undefined} barSize={barSize}
            stroke="rgb(var(--surface))" strokeWidth={stacked ? 1 : 0}
            radius={stacked ? (i === series.length - 1 ? (vertical ? [0, 4, 4, 0] : [4, 4, 0, 0]) : 0) : (vertical ? [0, 4, 4, 0] : [4, 4, 0, 0])} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function Donut({ data, height = 220, format, center }: { data: { name: string; value: number; color: string }[]; height?: number; format?: (v: number) => string; center?: ReactNode }) {
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="94%" paddingAngle={2} stroke="rgb(var(--surface))" strokeWidth={2} cornerRadius={4}>
            {data.map((d) => <Cell key={d.name} fill={d.color} />)}
          </Pie>
          <Tooltip content={<ChartTooltip format={format} />} />
        </PieChart>
      </ResponsiveContainer>
      {center && <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">{center}</div>}
    </div>
  );
}

/** Radial progress ring for single headline percentages. */
export function Ring({ value, size = 120, stroke = 10, color = "rgb(var(--primary))", children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--surface-2))" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, value) / 100)} style={{ transition: "stroke-dashoffset 1s ease" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function Sparkline({ values, color = "rgb(var(--primary))", height = 36 }: { values: number[]; color?: string; height?: number }) {
  const min = Math.min(...values), max = Math.max(...values), w = 100;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${height - ((v - min) / (max - min || 1)) * (height - 4) - 2}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
