import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { deleteWeight, setWeight } from '../data';
import { useAdaptiveTdee, useEntriesRange, useSettings, useTargets } from '../hooks';
import { useNav } from '../nav';
import { addDays, dateRange, daysBetween, fmtDayLabel, fmtShort, startOfWeek, todayStr } from '../lib/dates';
import { fmtKcal, sumItems } from '../lib/nutrition';
import { fromDisplayWeight, toDisplayWeight, weightUnit } from '../lib/units';
import type { WeightEntry } from '../types';
import { CalorieBars, WeightChart, type BarDatum } from '../charts';
import { ActionSheet, Icon, MacroBar, MACROS, NumInput, Row, Screen, Segmented, Sheet } from '../ui';

type Range = '7' | '30' | '90' | '365';

/** 7-day trailing average of weigh-ins: smooths out water-weight noise. */
export function weightTrend(ws: WeightEntry[]): { date: string; kg: number }[] {
  return ws.map((w) => {
    const from = addDays(w.date, -6);
    const win = ws.filter((x) => x.date >= from && x.date <= w.date);
    return { date: w.date, kg: win.reduce((s, x) => s + x.kg, 0) / win.length };
  });
}

export function ProgressScreen() {
  const nav = useNav();
  const settings = useSettings();
  const [range, setRange] = useState<Range>('30');
  const today = todayStr();
  const days = Number(range);
  const start = addDays(today, -(days - 1));
  const dates = useMemo(() => dateRange(start, days), [start, days]);
  const weights = useLiveQuery(() => db.weights.orderBy('date').toArray(), []);
  const entries = useEntriesRange(start, today);
  const targets = useTargets(dates);

  // Adaptive TDEE uses the last 4 complete weeks regardless of the chosen range.
  const tdeeEst = useAdaptiveTdee();

  const units = settings?.units ?? 'imperial';
  const wu = weightUnit(units);
  const disp = (kg: number) => toDisplayWeight(kg, units);

  const weightView = useMemo(() => {
    if (!weights) return null;
    const trend = weightTrend(weights);
    const inRange = weights.filter((w) => w.date >= start);
    const trendIn = trend.filter((t) => t.date >= start);
    const latest = trend[trend.length - 1];
    const first = trendIn[0];
    const change = latest && first && latest.date !== first.date ? latest.kg - first.kg : null;
    const spanDays = latest && first ? daysBetween(first.date, latest.date) : 0;
    return {
      points: inRange.map((w) => ({ date: w.date, value: disp(w.kg) })),
      trend: trendIn.map((t) => ({ date: t.date, value: disp(t.kg) })),
      latest,
      change,
      perWeek: change != null && spanDays >= 6 ? (change / spanDays) * 7 : null,
      recent: [...weights].reverse().slice(0, 8),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weights, start, units]);

  const nutrition = useMemo(() => {
    if (!entries || !targets) return null;
    const byDay = new Map<string, typeof entries>();
    for (const e of entries) if (!e.planned) (byDay.get(e.date) ?? byDay.set(e.date, []).get(e.date)!).push(e);
    let daily: BarDatum[] = dates.map((d) => ({ date: d, value: sumItems(byDay.get(d) ?? []).kcal, target: targets.get(d)?.kcal ?? 0 }));
    const logged = dates.filter((d) => byDay.has(d));
    const sums = logged.map((d) => sumItems(byDay.get(d)!));
    const avg = (f: (i: number) => number) => (logged.length ? logged.reduce((s, _d, i) => s + f(i), 0) / logged.length : 0);
    const tg = (d: string) => targets.get(d)!;
    const onTarget = logged.filter((d, i) => Math.abs(sums[i].kcal - tg(d).kcal) <= tg(d).kcal * 0.1).length;
    const tableRows = [...daily].reverse();
    if (days > 90) {
      // A year of daily bars is unreadable on a phone; show weekly averages of logged days instead.
      const weeks = new Map<string, { sum: number; n: number; t: number; tn: number }>();
      for (const d of daily) {
        const w = startOfWeek(d.date);
        const acc = weeks.get(w) ?? { sum: 0, n: 0, t: 0, tn: 0 };
        if (d.value > 0) {
          acc.sum += d.value;
          acc.n += 1;
        }
        acc.t += d.target;
        acc.tn += 1;
        weeks.set(w, acc);
      }
      daily = [...weeks].map(([date, a]) => ({ date, value: a.n ? a.sum / a.n : 0, target: a.t / a.tn }));
    }
    return {
      daily,
      tableRows,
      logged: logged.length,
      onTarget,
      avgKcal: avg((i) => sums[i].kcal),
      avgTarget: avg((i) => tg(logged[i]).kcal),
      avgMacro: Object.fromEntries(MACROS.map((m) => [m.key, avg((i) => sums[i][m.key])])) as Record<'protein' | 'carbs' | 'fat', number>,
      avgMacroTarget: Object.fromEntries(MACROS.map((m) => [m.key, avg((i) => tg(logged[i])[m.key])])) as Record<'protein' | 'carbs' | 'fat', number>,
    };
  }, [entries, targets, dates, days]);

  const goal = settings?.profile?.goal ?? 'maintain';
  const changeClass = (c: number) => (goal === 'maintain' ? '' : (goal === 'lose' ? c < 0 : c > 0) ? 'delta-good' : 'over');
  const signed = (v: number, digits = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(digits)}`;

  return (
    <Screen
      largeTitle="Progress"
      right={
        <button className="icon-btn" onClick={() => nav.sheet(<WeightSheet />)}>
          <Icon name="plus" /> Weight
        </button>
      }
    >
      <Segmented
        options={[
          { value: '7', label: '7D' },
          { value: '30', label: '30D' },
          { value: '90', label: '90D' },
          { value: '365', label: '1Y' },
        ]}
        value={range}
        onChange={setRange}
      />

      {/* ---- weight ---- */}
      <div className="card">
        <div className="card-title">Weight</div>
        {weightView && weightView.latest ? (
          <>
            <div className="stat-grid">
              <div className="stat">
                <div className="label">Trend weight</div>
                <div className="value">
                  {disp(weightView.latest.kg).toFixed(1)}
                  <small>{wu}</small>
                </div>
              </div>
              <div className="stat">
                <div className="label">Change ({range === '365' ? '1y' : `${range}d`})</div>
                <div className={`value ${weightView.change != null ? changeClass(weightView.change) : ''}`}>
                  {weightView.change != null ? signed(disp(weightView.change)) : '–'}
                  <small>{wu}</small>
                </div>
              </div>
              <div className="stat">
                <div className="label">Per week</div>
                <div className={`value ${weightView.perWeek != null ? changeClass(weightView.perWeek) : ''}`}>
                  {weightView.perWeek != null ? signed(disp(weightView.perWeek), 2) : '–'}
                  <small>{wu}</small>
                </div>
              </div>
            </div>
            {weightView.points.length > 0 ? (
              <WeightChart points={weightView.points} trend={weightView.trend} start={start} end={today} unit={wu} />
            ) : (
              <div className="empty">No weigh-ins in this range.</div>
            )}
            <div className="legend" style={{ marginTop: 8 }}>
              <span>
                <svg width="10" height="10">
                  <circle cx="5" cy="5" r="3.5" fill="var(--accent)" fillOpacity="0.35" />
                </svg>
                Weigh-in
              </span>
              <span>
                <svg width="16" height="10">
                  <path d="M1 5h14" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" />
                </svg>
                7-day trend
              </span>
            </div>
          </>
        ) : (
          <div className="empty" style={{ padding: '14px 0' }}>
            Log your weight a few times a week to see your trend.
            <div style={{ marginTop: 12 }}>
              <button className="btn sm" onClick={() => nav.sheet(<WeightSheet />)}>
                Log weight
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ---- calories ---- */}
      <div className="card">
        <div className="card-title">Calories{days > 90 ? ' (weekly averages)' : ''}</div>
        {nutrition && (
          <>
            <div className="stat-grid">
              <div className="stat">
                <div className="label">Avg / day</div>
                <div className="value">{nutrition.logged ? fmtKcal(nutrition.avgKcal) : '–'}</div>
              </div>
              <div className="stat">
                <div className="label">Avg target</div>
                <div className="value">{nutrition.logged ? fmtKcal(nutrition.avgTarget) : '–'}</div>
              </div>
              <div className="stat">
                <div className="label">On target ±10%</div>
                <div className="value">
                  {nutrition.onTarget}
                  <small>/ {nutrition.logged} days</small>
                </div>
              </div>
            </div>
            <CalorieBars data={nutrition.daily} />
            <div className="legend" style={{ marginTop: 8 }}>
              <span>
                <span className="swatch" style={{ background: 'var(--accent)' }} /> Eaten
              </span>
              <span>
                <svg width="16" height="10">
                  <path d="M1 5h14" stroke="var(--ink-2)" strokeWidth="1.5" />
                </svg>
                Target
              </span>
            </div>
            <details style={{ marginTop: 10 }}>
              <summary className="small ink-2">Daily numbers</summary>
              <table className="small num" style={{ width: '100%', marginTop: 8, borderCollapse: 'collapse' }}>
                <thead>
                  <tr className="muted">
                    <th style={{ textAlign: 'left', fontWeight: 500 }}>Day</th>
                    <th style={{ textAlign: 'right', fontWeight: 500 }}>Eaten</th>
                    <th style={{ textAlign: 'right', fontWeight: 500 }}>Target</th>
                  </tr>
                </thead>
                <tbody>
                  {nutrition.tableRows.map((r) => (
                    <tr key={r.date}>
                      <td>{fmtDayLabel(r.date)}</td>
                      <td style={{ textAlign: 'right' }}>{r.value ? fmtKcal(r.value) : '–'}</td>
                      <td style={{ textAlign: 'right' }}>{fmtKcal(r.target)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </div>

      {/* ---- macros ---- */}
      {nutrition && nutrition.logged > 0 && (
        <div className="card">
          <div className="card-title">Average macros</div>
          <div className="macro-bars" style={{ marginTop: 0 }}>
            {MACROS.map((m) => (
              <MacroBar key={m.key} macro={m.key} eaten={nutrition.avgMacro[m.key]} target={nutrition.avgMacroTarget[m.key]} />
            ))}
          </div>
          <div className="muted small" style={{ marginTop: 10 }}>
            Per logged day over the last {nutrition.logged} day{nutrition.logged === 1 ? '' : 's'} with food.
          </div>
        </div>
      )}

      {/* ---- adaptive TDEE ---- */}
      <div className="card">
        <div className="card-title">Your real-world calorie burn</div>
        {tdeeEst ? (
          <>
            <div className="big-num">
              {fmtKcal(tdeeEst.tdee)} <span className="ink-2" style={{ fontSize: 15, fontWeight: 500 }}>cal / day</span>
            </div>
            <div className="ink-2 small" style={{ marginTop: 4, lineHeight: 1.45 }}>
              Estimated from {tdeeEst.days} logged days and your weight trend ({signed(disp(tdeeEst.slopeKgPerWeek), 2)} {wu}/week) over the last 4 weeks. Use it in the
              goal calculator to set targets that match your body.
            </div>
          </>
        ) : (
          <div className="ink-2 small" style={{ lineHeight: 1.45 }}>
            Log your food and weigh in a few times a week. After about two weeks, this estimates how many calories you actually burn, which is often more accurate than formulas.
          </div>
        )}
      </div>

      {/* ---- weigh-ins ---- */}
      {weightView && weightView.recent.length > 0 && (
        <>
          <div className="section-label">Recent weigh-ins</div>
          <div className="list">
            {weightView.recent.map((w) => (
              <Row
                key={w.date}
                title={fmtDayLabel(w.date)}
                sub={w.date !== today ? fmtShort(w.date) : undefined}
                value={`${disp(w.kg).toFixed(1)} ${wu}`}
                onClick={() =>
                  nav.sheet(
                    <ActionSheet
                      title={`${fmtDayLabel(w.date)} · ${disp(w.kg).toFixed(1)} ${wu}`}
                      actions={[
                        { label: 'Edit', onClick: () => nav.sheet(<WeightSheet date={w.date} />) },
                        { label: 'Delete', destructive: true, onClick: () => deleteWeight(w.date) },
                      ]}
                    />,
                  )
                }
              />
            ))}
          </div>
        </>
      )}
    </Screen>
  );
}

export function WeightSheet({ date }: { date?: string }) {
  const nav = useNav();
  const settings = useSettings();
  const units = settings?.units ?? 'imperial';
  const [d, setD] = useState(date ?? todayStr());
  const existing = useLiveQuery(() => db.weights.get(d), [d]);
  const last = useLiveQuery(() => db.weights.orderBy('date').last(), []);
  const [value, setValue] = useState<number | null>(null);
  const shown = value ?? (existing ? Number(toDisplayWeight(existing.kg, units).toFixed(1)) : last ? Number(toDisplayWeight(last.kg, units).toFixed(1)) : null);
  return (
    <Sheet title="Log weight">
      <div className="list">
        <label className="field">
          <span className="label">Date</span>
          <input type="date" value={d} max={todayStr()} onChange={(e) => e.target.value && setD(e.target.value)} />
        </label>
        <label className="field">
          <span className="label">Weight</span>
          <NumInput value={shown} onChange={setValue} decimals={1} autoFocus ariaLabel="Weight" />
          <span className="unit">{weightUnit(units)}</span>
        </label>
      </div>
      <p className="hint">Weigh in the morning, after the bathroom and before eating, for the most consistent numbers.</p>
      <button
        className="btn block"
        disabled={!shown || shown <= 0}
        onClick={async () => {
          await setWeight(d, fromDisplayWeight(shown!, units));
          nav.sheet(null);
          nav.toast(`Logged ${shown} ${weightUnit(units)}`);
        }}
      >
        Save
      </button>
    </Sheet>
  );
}
