// Live database queries: components re-render automatically when the data changes.
import { useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import { getSettings } from './data';
import { addDays, todayStr, weekday } from './lib/dates';
import { adaptiveTdee } from './lib/tdee';
import type { DayType, LogEntry, Settings } from './types';

export function useSettings(): Settings | undefined {
  return useLiveQuery(() => getSettings(), []);
}

export function useDayTypes(): DayType[] | undefined {
  return useLiveQuery(() => db.dayTypes.toArray(), []);
}

export function resolveDayType(
  date: string,
  settings: Settings,
  dayTypes: DayType[],
  overrides: Map<string, number>,
): DayType {
  const id = overrides.get(date) ?? settings.schedule[weekday(date)];
  return dayTypes.find((d) => d.id === id) ?? dayTypes[0];
}

/** The calorie/macro target that applies on each of the given dates. */
export function useTargets(dates: string[]): Map<string, DayType> | undefined {
  const key = dates.join(',');
  const result = useLiveQuery(async () => {
    const [settings, dayTypes, overrides] = await Promise.all([
      getSettings(),
      db.dayTypes.toArray(),
      dates.length ? db.overrides.where('date').anyOf(dates).toArray() : Promise.resolve([]),
    ]);
    const map = new Map(overrides.map((o) => [o.date, o.dayTypeId]));
    const out = new Map<string, DayType>();
    if (!dayTypes.length) return out;
    for (const d of dates) out.set(d, resolveDayType(d, settings, dayTypes, map));
    return out;
  }, [key]);
  // While a new set of dates loads, the live query still holds the previous result; don't hand that out.
  return result && dates.every((d) => result.has(d)) ? result : undefined;
}

export function useTarget(date: string): DayType | undefined {
  const t = useTargets([date])?.get(date);
  // Keep showing the last target for the split second a new date loads, instead of a spinner flash.
  const last = useRef<DayType | undefined>(undefined);
  if (t) last.current = t;
  return t ?? last.current;
}

export function useHasOverride(date: string): boolean {
  return useLiveQuery(async () => !!(await db.overrides.get(date)), [date]) ?? false;
}

export function useEntries(date: string): LogEntry[] | undefined {
  return useLiveQuery(() => db.entries.where('date').equals(date).sortBy('createdAt'), [date]);
}

export function useEntriesRange(start: string, end: string): LogEntry[] | undefined {
  return useLiveQuery(() => db.entries.where('date').between(start, end, true, true).toArray(), [start, end]);
}

/** Real-world TDEE from the last 4 complete weeks of food logs and weigh-ins (null until there's enough data). */
export function useAdaptiveTdee() {
  const today = todayStr();
  return useLiveQuery(async () => {
    const s = addDays(today, -28);
    const e = addDays(today, -1);
    const [es, ws] = await Promise.all([db.entries.where('date').between(s, e, true, true).toArray(), db.weights.where('date').between(s, today, true, true).sortBy('date')]);
    const byDay = new Map<string, number>();
    for (const x of es) if (!x.planned) byDay.set(x.date, (byDay.get(x.date) ?? 0) + x.per.kcal * x.qty);
    // Skip days that look half-logged so they don't drag the estimate down.
    const intake = [...byDay].filter(([, k]) => k >= 800).map(([date, kcal]) => ({ date, kcal }));
    return adaptiveTdee(intake, ws);
  }, [today]);
}

export function useLatestWeight() {
  return useLiveQuery(() => db.weights.orderBy('date').last(), []);
}
