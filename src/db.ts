import Dexie, { type Table } from 'dexie';
import type { DayOverride, DayType, Food, LogEntry, Meal, Settings, WeightEntry } from './types';
import { DEFAULT_MEALS } from './types';

interface KV {
  key: string;
  value: unknown;
}

class FuelDB extends Dexie {
  foods!: Table<Food, number>;
  meals!: Table<Meal, number>;
  entries!: Table<LogEntry, number>;
  dayTypes!: Table<DayType, number>;
  overrides!: Table<DayOverride, string>;
  weights!: Table<WeightEntry, string>;
  kv!: Table<KV, string>;

  constructor() {
    super('fuel');
    this.version(1).stores({
      foods: '++id, name, sourceKey, barcode, lastUsed, updatedAt',
      meals: '++id, name, lastUsed, updatedAt',
      entries: '++id, date, createdAt, [kind+refId]',
      dayTypes: '++id',
      overrides: 'date',
      weights: 'date',
      kv: 'key',
    });
  }
}

export const db = new FuelDB();

export const DEFAULT_SETTINGS: Settings = {
  units: 'imperial',
  mealNames: DEFAULT_MEALS,
  usdaKey: '',
  schedule: [],
  profile: null,
};

/** First launch: create a starter day type and settings so every screen has something to show. */
export async function ensureDefaults(): Promise<void> {
  await db.transaction('rw', db.dayTypes, db.kv, async () => {
    let first = await db.dayTypes.toCollection().first();
    if (!first) {
      const id = await db.dayTypes.add({ name: 'Everyday', kcal: 2000, protein: 150, carbs: 200, fat: 67, mode: 'percent' });
      first = await db.dayTypes.get(id);
    }
    const s = (await db.kv.get('settings'))?.value as Settings | undefined;
    if (!s) {
      await db.kv.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, schedule: Array(7).fill(first!.id) } });
    }
  });
  // Ask Safari to keep our data even under storage pressure.
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* not supported */
  }
}
