"use client";

import { useId, useState } from "react";

import { useWorkspace } from "@/lib/workspace";

/**
 * Small, dependency-free charts in the design system's two series colours. Marks are thin, the
 * axis hairline, labels in text tokens; every mark has a hover tooltip and a table lives beside
 * the chart in the page (see the dashboard). Single-series charts carry no legend.
 */

const SERIES = "#8c1c22";
const MUTED = "#e3c3c5";

export type Point = { label: string; value: number; hint?: string };

/** Vertical columns over time (one series). Values are plain numbers already in major units. */
export function ColumnChart({ points, format, height = 160, highlightLast = true }: { points: Point[]; format: (value: number) => string; height?: number; highlightLast?: boolean }) {
  const { t } = useWorkspace();
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...points.map((p) => p.value), 0);
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const width = 600;
  const padStart = 44;
  const padBottom = 22;
  const plotW = width - padStart - 8;
  const plotH = height - padBottom - 8;
  const band = plotW / Math.max(points.length, 1);
  const barW = Math.min(24, Math.max(4, band - 2));
  const y = (value: number) => 8 + plotH - (value / top) * plotH;
  const labelEvery = Math.ceil(points.length / 6);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-labelledby={`${id}-title`}>
        <title id={`${id}-title`}>{t("Sales by day")}</title>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={padStart} x2={width - 8} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" strokeWidth={1} />
            <text x={padStart - 6} y={y(tick) + 3} textAnchor="end" className="fill-ink-soft" fontSize={10}>{compact(tick)}</text>
          </g>
        ))}
        {points.map((point, index) => {
          const x = padStart + index * band + (band - barW) / 2;
          const h = Math.max(0, (point.value / top) * plotH);
          const last = index === points.length - 1;
          return (
            <g key={point.label} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)}>
              <rect x={padStart + index * band} y={8} width={band} height={plotH} fill="transparent" />
              {h > 0 ? <path d={roundedTop(x, y(point.value), barW, h, 4)} fill={highlightLast && !last && active !== index ? MUTED : SERIES} /> : null}
              {index % labelEvery === 0 || last ? <text x={x + barW / 2} y={height - 6} textAnchor="middle" className="fill-ink-soft" fontSize={10}>{point.label}</text> : null}
            </g>
          );
        })}
      </svg>
      {active !== null ? (
        <div className="pointer-events-none absolute top-0 rounded-md bg-panel px-2 py-1 text-xs text-panel-ink shadow-lg" style={{ insetInlineStart: `${((padStart + active * band) / width) * 100}%` }}>
          <span className="block text-panel-ink-soft">{points[active].hint ?? points[active].label}</span>
          <span className="block font-semibold tabular-nums">{format(points[active].value)}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Horizontal bars ranked by value (one series); the label sits at the start, the value at the tip. */
export function BarList({ points, format, max: maxValue }: { points: Point[]; format: (value: number) => string; max?: number }) {
  const max = maxValue ?? Math.max(...points.map((p) => p.value), 0) ?? 1;
  return (
    <ul className="flex flex-col gap-2.5">
      {points.map((point) => (
        <li key={point.label} className="group text-sm" title={`${point.label}: ${format(point.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3"><span className="truncate">{point.label}</span><span className="shrink-0 font-medium tabular-nums">{format(point.value)}</span></div>
          <div className="h-2 rounded-full bg-surface-muted"><div className="h-2 rounded-full transition-[width] duration-500" style={{ width: `${max > 0 ? Math.max((point.value / max) * 100, point.value > 0 ? 1.5 : 0) : 0}%`, backgroundColor: SERIES }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function StatTile({ label, value, delta, hint, tone }: { label: string; value: string; delta?: string | null; hint?: string; tone?: "warning" | "danger" }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-xs tracking-wide text-ink-soft uppercase">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tracking-tight ${tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : ""}`}>{value}</p>
      {delta ? <p className={`mt-0.5 text-xs font-medium ${delta.startsWith("-") ? "text-danger" : "text-[#2e7d32]"}`}>{delta}</p> : hint ? <p className="mt-0.5 text-xs text-ink-soft">{hint}</p> : null}
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + radius} Q${x},${y} ${x + radius},${y} H${x + w - radius} Q${x + w},${y} ${x + w},${y + radius} V${y + h} Z`;
}

function niceTicks(max: number) {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((candidate) => candidate >= raw) ?? power;
  const ticks = [];
  for (let value = 0; value <= max + step - 0.0001; value += step) ticks.push(Math.round(value * 1000) / 1000);
  return ticks;
}

function compact(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (value >= 10_000) return `${(value / 1000).toFixed(0)}K`;
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

const SECOND = "#ad7f22";

export type PairPoint = { label: string; hint?: string; first: number; second: number };

/**
 * Two series side by side over time (bought against sold, money in against money out).
 * A legend names both; hovering a month shows the two figures.
 */
export function PairedColumns({ points, names, title, format, height = 220, width = 600 }: { points: PairPoint[]; names: [string, string]; title: string; format: (value: number) => string; height?: number; width?: number }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...points.flatMap((p) => [p.first, p.second]), 0);
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const padStart = 44;
  const padBottom = 22;
  const plotW = width - padStart - 8;
  const plotH = height - padBottom - 8;
  const band = plotW / Math.max(points.length, 1);
  const barW = Math.min(18, Math.max(3, (band - 8) / 2));
  const y = (value: number) => 8 + plotH - (value / top) * plotH;
  return (
    <div className="relative">
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft">
        {names.map((name, index) => (
          <li key={name} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm" style={{ backgroundColor: index === 0 ? SERIES : SECOND }} />
            {name}
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-labelledby={`${id}-title`}>
        <title id={`${id}-title`}>{title}</title>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={padStart} x2={width - 8} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" strokeWidth={1} />
            <text x={padStart - 6} y={y(tick) + 3} textAnchor="end" className="fill-ink-soft" fontSize={10}>{compact(tick)}</text>
          </g>
        ))}
        {points.map((point, index) => {
          const x = padStart + index * band + (band - barW * 2 - 2) / 2;
          const dim = active !== null && active !== index ? 0.45 : 1;
          return (
            <g key={point.label} opacity={dim} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)}>
              <rect x={padStart + index * band} y={8} width={band} height={plotH} fill="transparent" />
              {point.first > 0 ? <path d={roundedTop(x, y(point.first), barW, (point.first / top) * plotH, 3)} fill={SERIES} /> : null}
              {point.second > 0 ? <path d={roundedTop(x + barW + 2, y(point.second), barW, (point.second / top) * plotH, 3)} fill={SECOND} /> : null}
              <text x={padStart + index * band + band / 2} y={height - 6} textAnchor="middle" className="fill-ink-soft" fontSize={10}>{point.label}</text>
            </g>
          );
        })}
      </svg>
      {active !== null ? (
        <div className="pointer-events-none absolute top-6 rounded-md bg-panel px-2.5 py-1.5 text-xs text-panel-ink shadow-lg" style={{ insetInlineStart: `${Math.min(((padStart + active * band) / width) * 100, 70)}%` }}>
          <span className="block text-panel-ink-soft">{points[active].hint ?? points[active].label}</span>
          <span className="block tabular-nums">{names[0]}: <b className="font-semibold">{format(points[active].first)}</b></span>
          <span className="block tabular-nums">{names[1]}: <b className="font-semibold">{format(points[active].second)}</b></span>
        </div>
      ) : null}
    </div>
  );
}

function smooth(points: [number, number][]) {
  return points.reduce((path, [x, y], index) => {
    if (index === 0) return `M${x},${y}`;
    const [px, py] = points[index - 1];
    const mid = (px + x) / 2;
    return `${path} C${mid},${py} ${mid},${y} ${x},${y}`;
  }, "");
}

/** A small filled line with no axes: the shape of a figure over time, inside a card. */
export function Spark({ values, colour = "#d9a441", height = 64 }: { values: number[]; colour?: string; height?: number }) {
  const id = useId();
  if (values.length < 2) return null;
  const width = 300;
  const max = Math.max(...values, 0) || 1;
  const coords = values.map((value, index): [number, number] => [(index / (values.length - 1)) * width, 4 + (height - 8) * (1 - value / max)]);
  const line = smooth(coords);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={colour} stopOpacity={0.45} />
          <stop offset="100%" stopColor={colour} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L${width},${height} L0,${height} Z`} fill={`url(#${id}-fill)`} />
      <path d={line} fill="none" stroke={colour} strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Two smooth lines over time with a soft fill, a dot on every month and the figures of the month
 * under the pointer. Easier to read than bars when the question is "is it going up or down".
 */
export function TrendLines({ points, names, title, format, height = 260, width = 900 }: { points: PairPoint[]; names: [string, string]; title: string; format: (value: number) => string; height?: number; width?: number }) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(...points.flatMap((p) => [p.first, p.second]), 0);
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const padStart = 48;
  const padBottom = 26;
  const plotW = width - padStart - 16;
  const plotH = height - padBottom - 12;
  const step = points.length > 1 ? plotW / (points.length - 1) : 0;
  const x = (index: number) => padStart + (points.length > 1 ? index * step : plotW / 2);
  const y = (value: number) => 12 + plotH - (value / top) * plotH;
  const series: [string, (p: PairPoint) => number][] = [[SERIES, (p) => p.first], [SECOND, (p) => p.second]];
  const totals = [points.reduce((sum, p) => sum + p.first, 0), points.reduce((sum, p) => sum + p.second, 0)];
  return (
    <div className="relative">
      <ul className="mb-3 flex flex-wrap gap-x-6 gap-y-2">
        {names.map((name, index) => (
          <li key={name} className="flex items-center gap-2.5">
            <span aria-hidden className="h-8 w-1.5 rounded-full" style={{ backgroundColor: series[index][0] }} />
            <span>
              <span className="block text-xs text-ink-soft">{name}</span>
              <span className="block text-base font-bold tabular-nums">{format(totals[index])}</span>
            </span>
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-labelledby={`${id}-title`} onMouseLeave={() => setActive(null)}>
        <title id={`${id}-title`}>{title}</title>
        <defs>
          {series.map(([colour], index) => (
            <linearGradient key={colour} id={`${id}-g${index}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={colour} stopOpacity={0.22} />
              <stop offset="100%" stopColor={colour} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={padStart} x2={width - 16} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" strokeWidth={1} strokeDasharray={tick === 0 ? undefined : "3 5"} />
            <text x={padStart - 8} y={y(tick) + 4} textAnchor="end" className="fill-ink-soft" fontSize={12}>{compact(tick)}</text>
          </g>
        ))}
        {active !== null ? <line x1={x(active)} x2={x(active)} y1={12} y2={12 + plotH} stroke="var(--color-line-strong)" strokeWidth={1} /> : null}
        {series.map(([colour, pick], index) => {
          const coords = points.map((p, i): [number, number] => [x(i), y(pick(p))]);
          const line = smooth(coords);
          return (
            <g key={colour}>
              {coords.length > 1 ? <path d={`${line} L${coords[coords.length - 1][0]},${12 + plotH} L${coords[0][0]},${12 + plotH} Z`} fill={`url(#${id}-g${index})`} /> : null}
              <path d={line} fill="none" stroke={colour} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
              {coords.map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r={active === i ? 5.5 : 3.5} fill="#fff" stroke={colour} strokeWidth={2.5} />)}
            </g>
          );
        })}
        {points.map((point, index) => (
          <g key={point.label} onMouseEnter={() => setActive(index)}>
            <rect x={x(index) - (step || plotW) / 2} y={0} width={step || plotW} height={height} fill="transparent" />
            <text x={x(index)} y={height - 6} textAnchor="middle" className={active === index ? "fill-ink font-semibold" : "fill-ink-soft"} fontSize={12}>{point.label}</text>
          </g>
        ))}
      </svg>
      {active !== null ? (
        <div className="pointer-events-none absolute top-14 rounded-xl bg-panel px-3 py-2 text-xs text-panel-ink shadow-xl" style={{ insetInlineStart: `${Math.min(Math.max((x(active) / width) * 100 - 8, 2), 72)}%` }}>
          <span className="block font-semibold">{points[active].hint ?? points[active].label}</span>
          {names.map((name, index) => (
            <span key={name} className="mt-0.5 flex items-center gap-1.5 tabular-nums">
              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: series[index][0] }} />
              {name}: <b className="font-semibold">{format(series[index][1](points[active]))}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A ring split into parts, with the answer that matters written in the middle. */
export function Donut({ parts, centre, caption, format }: { parts: { label: string; value: number; colour: string }[]; centre: string; caption: string; format: (value: number) => string }) {
  const total = parts.reduce((sum, part) => sum + Math.max(part.value, 0), 0);
  const radius = 54;
  const around = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative size-52">
        <svg viewBox="0 0 140 140" className="size-full -rotate-90" aria-hidden>
          <circle cx={70} cy={70} r={radius} fill="none" stroke="var(--color-surface-muted)" strokeWidth={13} />
          {total > 0 ? parts.map((part) => {
            const length = (Math.max(part.value, 0) / total) * around;
            const ring = <circle key={part.label} cx={70} cy={70} r={radius} fill="none" stroke={part.colour} strokeWidth={13} strokeDasharray={`${Math.max(length - 2, 0)} ${around}`} strokeDashoffset={-offset} strokeLinecap="butt" />;
            offset += length;
            return ring;
          }) : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xs text-ink-soft">{caption}</span>
          <span className="max-w-[7.5rem] text-[15px] leading-tight font-bold tabular-nums">{centre}</span>
        </div>
      </div>
      <ul className="w-full space-y-2 text-sm">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-2.5">
            <span aria-hidden className="size-3 rounded-full" style={{ backgroundColor: part.colour }} />
            <span className="flex-1 text-ink-soft">{part.label}</span>
            <span className="font-semibold tabular-nums">{format(part.value)}</span>
            <span className="w-10 text-end text-xs text-ink-faint tabular-nums">{total > 0 ? `${Math.round((Math.max(part.value, 0) / total) * 100)}%` : "—"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
