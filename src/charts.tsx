// Small dependency-free SVG charts with a touch/hover inspection layer.
import { useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { daysBetween, fmtShort, parseDate } from './lib/dates';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    if (!ref.current) return;
    setW(ref.current.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const start = Math.floor(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 0.5; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

const fmtTick = (v: number) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000)}K` : v.toLocaleString('en-US', { maximumFractionDigits: 1 }));

interface Hover {
  x: number;
  content: ReactNode;
}

function Tooltip({ hover, width }: { hover: Hover | null; width: number }) {
  if (!hover) return null;
  const x = Math.max(60, Math.min(width - 60, hover.x));
  return (
    <div className="tooltip" style={{ left: x }}>
      {hover.content}
    </div>
  );
}

// ---------- line chart (weight) ----------

export interface LinePoint {
  date: string;
  value: number;
}

/** Weigh-ins as dots, a trend line through them. */
export function WeightChart({ points, trend, start, end, unit }: { points: LinePoint[]; trend: LinePoint[]; start: string; end: string; unit: string }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<(Hover & { i: number }) | null>(null);
  const height = 190;
  const pad = { l: 38, r: 10, t: 26, b: 22 };
  const span = Math.max(1, daysBetween(start, end));
  const vals = [...points, ...trend].map((p) => p.value);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const ticks = niceTicks(lo - 0.5, hi + 0.5, 4);
  const y0 = ticks[0];
  const y1 = ticks[ticks.length - 1];
  const x = (d: string) => pad.l + (daysBetween(start, d) / span) * (width - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0 || 1)) * (height - pad.t - pad.b);
  const path = trend.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const xLabels = [start, end];

  function onMove(e: ReactPointerEvent<SVGSVGElement>) {
    if (!points.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i;
    });
    const p = points[best];
    const t = trend.find((q) => q.date === p.date);
    setHover({
      i: best,
      x: x(p.date),
      content: (
        <>
          <b>{fmtShort(p.date)}</b> · {p.value.toFixed(1)} {unit}
          {t && <div style={{ opacity: 0.8 }}>trend {t.value.toFixed(1)} {unit}</div>}
        </>
      ),
    });
  }

  const hp = hover ? points[hover.i] : null;

  return (
    <div className="chart" ref={ref}>
      <Tooltip hover={hover} width={width} />
      <svg height={height} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Weight over time">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
            <text className="tick" x={pad.l - 6} y={y(t) + 4} textAnchor="end">
              {fmtTick(t)}
            </text>
          </g>
        ))}
        {xLabels.map((d, i) => (
          <text key={d + i} className="tick" x={x(d)} y={height - 4} textAnchor={i === 0 ? 'start' : 'end'}>
            {fmtShort(d)}
          </text>
        ))}
        {hp && <line x1={x(hp.date)} x2={x(hp.date)} y1={pad.t - 6} y2={height - pad.b} stroke="var(--axis)" strokeWidth={1} />}
        {points.map((p) => (
          <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r={3} fill="var(--accent)" fillOpacity={0.35} />
        ))}
        {trend.length > 1 && <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
        {trend.length > 0 && (
          <circle cx={x(trend[trend.length - 1].date)} cy={y(trend[trend.length - 1].value)} r={4.5} fill="var(--accent)" stroke="var(--card)" strokeWidth={2} />
        )}
        {hp && <circle cx={x(hp.date)} cy={y(hp.value)} r={5} fill="var(--accent)" stroke="var(--card)" strokeWidth={2} />}
      </svg>
    </div>
  );
}

// ---------- bar chart (calories vs target) ----------

export interface BarDatum {
  date: string;
  value: number;
  target: number;
}

export function CalorieBars({ data }: { data: BarDatum[] }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<(Hover & { i: number }) | null>(null);
  const height = 180;
  const pad = { l: 40, r: 6, t: 26, b: 22 };
  const max = Math.max(1, ...data.map((d) => Math.max(d.value, d.target)));
  const ticks = niceTicks(0, max * 1.05, 4);
  const top = ticks[ticks.length - 1] || 1;
  const n = data.length || 1;
  const slot = (width - pad.l - pad.r) / n;
  const bw = Math.max(2, Math.min(24, slot - 2));
  const y = (v: number) => pad.t + (1 - v / top) * (height - pad.t - pad.b);
  const base = y(0);
  const cx = (i: number) => pad.l + slot * i + slot / 2;
  const labelEvery = n <= 7 ? 1 : Math.ceil(n / 5);

  function bar(i: number, v: number) {
    const h = base - y(v);
    if (h <= 0) return '';
    const r = Math.min(4, bw / 2, h);
    const x0 = cx(i) - bw / 2;
    const x1 = x0 + bw;
    const yt = base - h;
    return `M${x0},${base}V${yt + r}Q${x0},${yt} ${x0 + r},${yt}H${x1 - r}Q${x1},${yt} ${x1},${yt + r}V${base}Z`;
  }

  function onMove(e: ReactPointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - rect.left - pad.l) / slot)));
    const d = data[i];
    if (!d) return;
    const diff = d.value - d.target;
    setHover({
      i,
      x: cx(i),
      content: (
        <>
          <b>{parseDate(d.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</b>
          <div>
            {Math.round(d.value).toLocaleString()} of {Math.round(d.target).toLocaleString()} cal
            {d.value > 0 && <> · {diff > 0 ? `${Math.round(diff)} over` : `${Math.round(-diff)} under`}</>}
          </div>
        </>
      ),
    });
  }

  // Target drawn as a step line so changing day types (training/rest) show up.
  const targetPath = data.map((d, i) => `${i ? 'L' : 'M'}${(pad.l + slot * i).toFixed(1)},${y(d.target).toFixed(1)}H${(pad.l + slot * (i + 1)).toFixed(1)}`).join('');

  return (
    <div className="chart" ref={ref}>
      <Tooltip hover={hover} width={width} />
      <svg height={height} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Daily calories against target">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={width - pad.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} strokeWidth={1} />
            <text className="tick" x={pad.l - 6} y={y(t) + 4} textAnchor="end">
              {fmtTick(t)}
            </text>
          </g>
        ))}
        {hover && <rect x={cx(hover.i) - slot / 2} y={pad.t - 4} width={slot} height={base - pad.t + 4} fill="var(--seg-bg)" rx={4} />}
        {data.map((d, i) => (
          <path key={d.date} d={bar(i, d.value)} fill="var(--accent)" />
        ))}
        <path d={targetPath} fill="none" stroke="var(--ink-2)" strokeOpacity={0.7} strokeWidth={1.5} />
        {data.map((d, i) =>
          i % labelEvery === 0 ? (
            <text key={'l' + d.date} className="tick" x={cx(i)} y={height - 4} textAnchor="middle">
              {n <= 7 ? parseDate(d.date).toLocaleDateString('en-US', { weekday: 'narrow' }) : fmtShort(d.date)}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}
