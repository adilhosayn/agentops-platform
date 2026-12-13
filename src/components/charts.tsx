"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DailyPoint } from "@/lib/metrics/overview";
import { formatMs, formatPct, formatUsd, shortDate } from "@/lib/format";

/* Categorical slots validated for color vision deficiency (see dataviz palette). */
const S1 = "#257de0";
const S2 = "#f47230";
const S3 = "#00b894";
const GRID = "#e2e8f0";
const AXIS = { fontSize: 11, fill: "#64748b" };

const dayLabel = (d: string) => shortDate(`${d}T12:00:00Z`);

function Frame({ children, height = 220 }: { children: React.ReactElement; height?: number }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

const tooltipStyle = { borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12, boxShadow: "0 4px 12px rgba(15,23,42,0.08)" };

export function RunsOutcomeChart({ data }: { data: DailyPoint[] }) {
  return (
    <Frame>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tickFormatter={dayLabel} tick={AXIS} axisLine={false} tickLine={false} minTickGap={16} />
        <YAxis allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => dayLabel(String(d))} cursor={{ fill: "#f1f5f9" }} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="resolved" name="Resolved" stackId="a" fill={S1} stroke="#fff" strokeWidth={1} maxBarSize={28} />
        <Bar dataKey="escalated" name="Escalated or awaiting approval" stackId="a" fill={S2} stroke="#fff" strokeWidth={1} maxBarSize={28} />
        <Bar dataKey="refused" name="Refused or error" stackId="a" fill={S3} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={28} />
      </BarChart>
    </Frame>
  );
}

export function LatencyChart({ data }: { data: DailyPoint[] }) {
  return (
    <Frame>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tickFormatter={dayLabel} tick={AXIS} axisLine={false} tickLine={false} minTickGap={16} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => formatMs(Number(v))} width={56} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => dayLabel(String(d))} formatter={(v) => [formatMs(Number(v)), "Average latency"]} />
        <Line type="monotone" dataKey="avgLatencyMs" name="Average latency" stroke={S1} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
      </LineChart>
    </Frame>
  );
}

export function CostChart({ data }: { data: DailyPoint[] }) {
  return (
    <Frame>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="date" tickFormatter={dayLabel} tick={AXIS} axisLine={false} tickLine={false} minTickGap={16} />
        <YAxis tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => formatUsd(Number(v))} width={64} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(d) => dayLabel(String(d))} formatter={(v, name) => [formatUsd(Number(v)), name]} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="costUsd" name="Actual spend" stroke={S1} strokeWidth={2} dot={{ r: 3 }} />
        <Line type="monotone" dataKey="projectedCostUsd" name="Projected on configured model" stroke={S2} strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} />
      </LineChart>
    </Frame>
  );
}

export interface TrendPoint {
  label: string;
  date: string;
  overall: number;
  correctness: number;
  citationQuality: number;
  refusalSafety: number;
}

export function QualityTrendChart({ data, height = 220 }: { data: TrendPoint[]; height?: number }) {
  const rows = data.map((d, i) => ({ ...d, run: `Run ${i + 1}` }));
  return (
    <Frame height={height}>
      <LineChart data={rows} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="run" tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis domain={[0, 1]} tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => formatPct(Number(v))} width={48} />
        <Tooltip
          contentStyle={tooltipStyle}
          labelFormatter={(_, p) => (p?.[0]?.payload ? `${p[0].payload.label} · ${shortDate(p[0].payload.date)}` : "")}
          formatter={(v, name) => [formatPct(Number(v), 1), name]}
        />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
        <Line type="monotone" dataKey="overall" name="Overall" stroke={S1} strokeWidth={2} dot={{ r: 4 }} />
        <Line type="monotone" dataKey="correctness" name="Correctness" stroke={S2} strokeWidth={2} dot={{ r: 3 }} />
        <Line type="monotone" dataKey="citationQuality" name="Citation quality" stroke={S3} strokeWidth={2} dot={{ r: 3 }} />
      </LineChart>
    </Frame>
  );
}

export function ScoreBars({ data }: { data: { name: string; value: number }[] }) {
  return (
    <Frame height={180}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
        <CartesianGrid stroke={GRID} horizontal={false} />
        <XAxis type="number" domain={[0, 1]} tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => formatPct(Number(v))} />
        <YAxis type="category" dataKey="name" tick={AXIS} axisLine={false} tickLine={false} width={110} />
        <Tooltip contentStyle={tooltipStyle} formatter={(v) => [formatPct(Number(v), 1), "Score"]} cursor={{ fill: "#f1f5f9" }} />
        <Bar dataKey="value" fill={S1} radius={[0, 4, 4, 0]} maxBarSize={18} />
      </BarChart>
    </Frame>
  );
}
