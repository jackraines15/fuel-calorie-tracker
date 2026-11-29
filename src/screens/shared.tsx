import { useState } from 'react';
import { copyEntries, setDayOverride } from '../data';
import { useDayTypes, useHasOverride, useSettings, useTarget } from '../hooks';
import { useNav } from '../nav';
import { addDays, fmtDayLabel, todayStr, WEEKDAY_LONG, weekday } from '../lib/dates';
import { fmtKcal } from '../lib/nutrition';
import type { LogEntry } from '../types';
import { Icon, Row, SelectField, Sheet } from '../ui';

export function toItem(e: LogEntry) {
  const { id: _id, date: _date, meal: _meal, planned: _planned, createdAt: _createdAt, ...item } = e;
  return item;
}

/** Copy entries to another day (and optionally a different meal). */
export function CopySheet({ entries, fromDate, defaultMeal, asPlanned }: { entries: LogEntry[]; fromDate: string; defaultMeal?: number; asPlanned?: boolean }) {
  const nav = useNav();
  const settings = useSettings();
  const [to, setTo] = useState(addDays(fromDate, 1));
  const [meal, setMeal] = useState<number>(defaultMeal ?? -1);
  const willPlan = asPlanned ?? to > todayStr();
  return (
    <Sheet title={`Copy ${entries.length} item${entries.length === 1 ? '' : 's'}`}>
      <div className="list">
        <label className="field">
          <span className="label">To</span>
          <input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
        </label>
        {settings && (
          <SelectField
            label="Meal"
            value={meal}
            options={[{ value: -1, label: 'Same meals' }, ...settings.mealNames.map((m, i) => ({ value: i, label: m }))]}
            onChange={setMeal}
          />
        )}
      </div>
      <p className="hint">{willPlan ? `They'll be added to ${fmtDayLabel(to)} as planned, so you can tick them off as you eat.` : `They'll be added to ${fmtDayLabel(to)} as eaten.`}</p>
      <button
        className="btn block"
        onClick={async () => {
          const n = await copyEntries(entries, to, meal === -1 ? undefined : meal, willPlan);
          nav.sheet(null);
          nav.toast(`Copied ${n} item${n === 1 ? '' : 's'} to ${fmtDayLabel(to)}`);
        }}
      >
        Copy
      </button>
    </Sheet>
  );
}

/** Pick which calorie/macro target applies on one date. */
export function DayTypeSheet({ date, onEditTargets }: { date: string; onEditTargets: () => void }) {
  const nav = useNav();
  const dayTypes = useDayTypes();
  const current = useTarget(date);
  const hasOverride = useHasOverride(date);
  const settings = useSettings();
  const scheduledId = settings?.schedule[weekday(date)];
  return (
    <Sheet title={`Target for ${fmtDayLabel(date)}`}>
      <div className="list">
        {dayTypes?.map((d) => (
          <Row
            key={d.id}
            title={d.name}
            sub={`${fmtKcal(d.kcal)} cal · P ${d.protein} · C ${d.carbs} · F ${d.fat}${d.id === scheduledId ? ` · scheduled for ${WEEKDAY_LONG[weekday(date)]}s` : ''}`}
            onClick={async () => {
              await setDayOverride(date, d.id === scheduledId ? null : d.id!);
              nav.sheet(null);
            }}
            right={current?.id === d.id ? <span style={{ color: 'var(--accent)' }}><Icon name="check" /></span> : <span style={{ width: 22 }} />}
          />
        ))}
      </div>
      {hasOverride && (
        <button
          className="btn secondary block"
          style={{ marginBottom: 10 }}
          onClick={async () => {
            await setDayOverride(date, null);
            nav.sheet(null);
          }}
        >
          Use the weekly schedule
        </button>
      )}
      <button
        className="btn ghost block"
        onClick={() => {
          nav.sheet(null);
          onEditTargets();
        }}
      >
        Edit targets & schedule
      </button>
    </Sheet>
  );
}

export function DatePickerSheet({ value, onPick }: { value: string; onPick: (d: string) => void }) {
  const nav = useNav();
  const [d, setD] = useState(value);
  return (
    <Sheet title="Go to date">
      <div className="list">
        <label className="field">
          <span className="label">Date</span>
          <input type="date" value={d} onChange={(e) => e.target.value && setD(e.target.value)} />
        </label>
      </div>
      <div style={{ display: 'flex', gap: 10 }}>
        <button
          className="btn secondary"
          onClick={() => {
            onPick(todayStr());
            nav.sheet(null);
          }}
        >
          Today
        </button>
        <button
          className="btn"
          onClick={() => {
            onPick(d);
            nav.sheet(null);
          }}
        >
          Go
        </button>
      </div>
    </Sheet>
  );
}
