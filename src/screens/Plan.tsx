import { useState } from 'react';
import { db } from '../db';
import { copyEntries, deleteEntries, setPlanned } from '../data';
import { useEntriesRange, useTargets } from '../hooks';
import { useNav } from '../nav';
import { addDays, dateRange, fmtDayLabel, fmtShort, startOfWeek, todayStr, WEEKDAY_SHORT, weekday } from '../lib/dates';
import { fmtG, fmtKcal, sumItems, ZERO, type Nutrients } from '../lib/nutrition';
import type { LogEntry } from '../types';
import { ActionSheet, Icon, MacroBar, MACROS, macroColor, Screen, Spinner } from '../ui';
import { CopySheet, DayTypeSheet } from './shared';

/** Week-at-a-glance meal planner: plan future days, see projected totals against each day's target. */
export function PlanScreen() {
  const nav = useNav();
  const [weekStart, setWeekStart] = useState(startOfWeek(nav.date));
  const days = dateRange(weekStart, 7);
  const entries = useEntriesRange(days[0], days[6]);
  const targets = useTargets(days);
  const today = todayStr();
  const thisWeek = startOfWeek(today);

  const weekNav = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, margin: '0 -6px 10px' }}>
      <button className="icon-btn" aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))}>
        <Icon name="back" />
      </button>
      <div style={{ flex: 1, textAlign: 'center', fontWeight: 600 }}>
        {fmtShort(days[0])} – {fmtShort(days[6])}
      </div>
      <button className="icon-btn" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}>
        <Icon name="next" />
      </button>
    </div>
  );

  if (!entries || !targets || targets.size === 0) {
    return (
      <Screen largeTitle="Meal plan">
        {weekNav}
        <div className="empty">
          <Spinner />
        </div>
      </Screen>
    );
  }

  const byDay = new Map<string, LogEntry[]>(days.map((d) => [d, []]));
  for (const e of entries) byDay.get(e.date)?.push(e);
  const stats = days.map((d) => {
    const list = byDay.get(d)!;
    return {
      date: d,
      list,
      eaten: sumItems(list.filter((e) => !e.planned)),
      planned: sumItems(list.filter((e) => e.planned)),
      target: targets.get(d)!,
    };
  });

  const sum = (pick: (s: (typeof stats)[number]) => Nutrients) => stats.reduce((acc, s) => {
    const n = pick(s);
    return { kcal: acc.kcal + n.kcal, protein: acc.protein + n.protein, carbs: acc.carbs + n.carbs, fat: acc.fat + n.fat };
  }, { ...ZERO });
  const wkEaten = sum((s) => s.eaten);
  const wkPlanned = sum((s) => s.planned);
  const wkTarget = sum((s) => s.target);
  const wkTotal = wkEaten.kcal + wkPlanned.kcal;
  const wkLeft = wkTarget.kcal - wkTotal;
  const daysWithFood = stats.filter((s) => s.list.length > 0).length;

  async function copyLastWeek() {
    const prev = await db.entries.where('date').between(addDays(weekStart, -7), addDays(weekStart, -1), true, true).toArray();
    const groups = new Map<string, LogEntry[]>();
    for (const e of prev) {
      const to = addDays(e.date, 7);
      if (to < today) continue; // don't back-fill days that already happened
      if (!groups.has(to)) groups.set(to, []);
      groups.get(to)!.push(e);
    }
    let n = 0;
    for (const [to, rows] of groups) n += await copyEntries(rows, to, undefined, true);
    nav.toast(n ? `Planned ${n} item${n === 1 ? '' : 's'} from last week` : 'Nothing from last week to copy onto the remaining days');
  }

  const plannedThisWeek = entries.filter((e) => e.planned);

  function dayMenu(d: string, list: LogEntry[]) {
    const plannedIds = list.filter((e) => e.planned).map((e) => e.id!);
    nav.sheet(
      <ActionSheet
        title={fmtDayLabel(d)}
        actions={[
          { label: 'Open in diary', onClick: () => openDay(d) },
          { label: 'Copy this day to…', hidden: !list.length, onClick: () => nav.sheet(<CopySheet entries={list} fromDate={d} asPlanned />) },
          { label: 'Change target for this day', onClick: () => nav.sheet(<DayTypeSheet date={d} onEditTargets={() => nav.setTab('goals')} />) },
          { label: 'Mark all eaten', hidden: !plannedIds.length || d > today, onClick: () => setPlanned(plannedIds, false) },
          {
            label: 'Clear planned items',
            destructive: true,
            hidden: !plannedIds.length,
            onClick: async () => {
              if (confirm(`Remove ${plannedIds.length} planned item${plannedIds.length === 1 ? '' : 's'}?`)) await deleteEntries(plannedIds);
            },
          },
        ]}
      />,
    );
  }

  function openDay(d: string) {
    nav.setDate(d);
    nav.setTab('diary');
  }

  return (
    <Screen
      largeTitle="Meal plan"
      right={
        weekStart !== thisWeek ? (
          <button className="link" style={{ padding: '0 10px' }} onClick={() => setWeekStart(thisWeek)}>
            This week
          </button>
        ) : undefined
      }
    >
      {weekNav}

      <div className="card">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, marginBottom: 10 }}>
          <div style={{ flex: 1 }}>
            <div className="ink-2 small">Week total (eaten + planned)</div>
            <div style={{ fontSize: 26, fontWeight: 700 }}>
              {fmtKcal(wkTotal)} <span className="ink-2" style={{ fontSize: 15, fontWeight: 500 }}>/ {fmtKcal(wkTarget.kcal)}</span>
            </div>
          </div>
          <div className={`small ${wkLeft < 0 ? 'over' : 'ink-2'}`} style={{ textAlign: 'right', fontWeight: 500 }}>
            {wkLeft < 0 ? `▲ ${fmtKcal(-wkLeft)} over` : `${fmtKcal(wkLeft)} unplanned`}
          </div>
        </div>
        <div className="macro-bars" style={{ marginTop: 6 }}>
          {MACROS.map((m) => (
            <MacroBar key={m.key} macro={m.key} eaten={wkEaten[m.key] / 7} planned={wkPlanned[m.key] / 7} target={wkTarget[m.key] / 7} />
          ))}
        </div>
        <div className="muted small" style={{ marginTop: 10 }}>
          Macro bars show the daily average across the week · {daysWithFood} of 7 days have food
        </div>
      </div>

      {stats.map((s) => {
        const total = s.eaten.kcal + s.planned.kcal;
        const t = s.target.kcal || 1;
        const ef = Math.min(1, s.eaten.kcal / t);
        const pf = Math.max(0, Math.min(1 - ef, s.planned.kcal / t));
        const over = total > s.target.kcal;
        return (
          <div key={s.date} className={`day-card ${s.date === today ? 'today' : ''}`} role="button" tabIndex={0} onClick={() => openDay(s.date)}>
            <div className="top">
              <div style={{ width: 44 }}>
                <div className="dname">{WEEKDAY_SHORT[weekday(s.date)]}</div>
                <div className="muted small">{fmtShort(s.date).split(' ')[1]}</div>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="num" style={{ fontWeight: 600 }}>
                  {fmtKcal(total)} <span className="ink-2" style={{ fontWeight: 400 }}>/ {fmtKcal(s.target.kcal)} cal</span>
                </div>
                <span className="day-type">{s.target.name}</span>
              </div>
              <div className={`small ${over ? 'over' : 'muted'}`} style={{ textAlign: 'right' }}>
                {s.list.length === 0 ? 'Not planned' : over ? `▲ ${fmtKcal(total - s.target.kcal)} over` : `${fmtKcal(s.target.kcal - total)} left`}
              </div>
              <button
                className="icon-btn"
                style={{ marginRight: -10 }}
                aria-label={`${fmtDayLabel(s.date)} options`}
                onClick={(e) => {
                  e.stopPropagation();
                  dayMenu(s.date, s.list);
                }}
              >
                <Icon name="more" />
              </button>
            </div>
            <div className="mbar-track" style={{ background: 'var(--accent-soft)' }}>
              {pf > 0 && <span style={{ left: 0, width: `${(ef + pf) * 100}%`, background: over ? 'var(--critical)' : 'var(--accent)', opacity: 0.38 }} />}
              <span style={{ left: 0, width: `${ef * 100}%`, background: over ? 'var(--critical)' : 'var(--accent)' }} />
            </div>
            {s.list.length > 0 && (
              <div className="day-macros">
                {MACROS.map((m) => {
                  const g = s.eaten[m.key] + s.planned[m.key];
                  return (
                    <span key={m.key}>
                      <span className="swatch" style={{ background: macroColor(m.key), width: 8, height: 8 }} />
                      {m.short} {fmtG(g)}/{fmtG(s.target[m.key])}
                    </span>
                  );
                })}
                <span className="spacer" />
                {s.planned.kcal > 0 && <span className="muted">{s.list.filter((e) => e.planned).length} planned</span>}
              </div>
            )}
          </div>
        );
      })}

      <div className="legend" style={{ margin: '4px 4px 16px' }}>
        <span>
          <span className="swatch" style={{ background: 'var(--accent)' }} /> Eaten
        </span>
        <span>
          <span className="swatch" style={{ background: 'var(--accent)', opacity: 0.38 }} /> Planned
        </span>
        <span>Tap a day to plan its meals</span>
      </div>

      <button className="btn ghost block" style={{ marginBottom: 10 }} onClick={copyLastWeek}>
        Repeat last week's food on the days left
      </button>
      {plannedThisWeek.length > 0 && (
        <button
          className="btn danger block"
          onClick={async () => {
            if (confirm(`Remove all ${plannedThisWeek.length} planned items this week? Eaten items stay.`)) await deleteEntries(plannedThisWeek.map((e) => e.id!));
          }}
        >
          Clear this week's plan
        </button>
      )}
    </Screen>
  );
}
