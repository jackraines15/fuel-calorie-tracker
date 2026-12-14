// All writes to the local database go through here.
import { db, DEFAULT_SETTINGS } from './db';
import { foodServings } from './lib/foods';
import { scale, type Item } from './lib/nutrition';
import { todayStr } from './lib/dates';
import { isOldStarterMeal, SET_1_FOODS, STARTER_SET, starterFood, starterMealItems } from './lib/starter';
import { STARTER_FOODS, STARTER_MEALS } from './starterMeals';
import type { DayType, Food, LogEntry, Meal, Settings } from './types';

// ---------- settings ----------

export async function getSettings(): Promise<Settings> {
  const v = (await db.kv.get('settings'))?.value as Partial<Settings> | undefined;
  return { ...DEFAULT_SETTINGS, ...v };
}

export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  // One read-write transaction per update, so saves made on every keystroke land in order.
  await db.transaction('rw', db.kv, async () => {
    const v = (await db.kv.get('settings'))?.value as Partial<Settings> | undefined;
    await db.kv.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, ...v, ...patch } });
  });
}

/** Remove a meal slot. Its entries move to the slot before it so nothing is lost. */
export async function removeMealSlot(index: number): Promise<void> {
  const s = await getSettings();
  if (s.mealNames.length <= 1) return;
  await db.transaction('rw', db.entries, db.kv, async () => {
    await db.entries.toCollection().modify((e) => {
      if (e.meal === index) e.meal = Math.max(0, index - 1);
      else if (e.meal > index) e.meal -= 1;
    });
    await db.kv.put({ key: 'settings', value: { ...s, mealNames: s.mealNames.filter((_, i) => i !== index) } });
  });
}

// ---------- diary ----------

async function touch(item: Item): Promise<void> {
  if (!item.refId) return;
  const now = Date.now();
  if (item.kind === 'food') {
    await db.foods
      .where('id')
      .equals(item.refId)
      .modify((f) => {
        f.useCount = (f.useCount ?? 0) + 1;
        f.lastUsed = now;
        f.lastServing = item.servingLabel;
        f.lastQty = item.qty;
      });
  } else if (item.kind === 'meal') {
    await db.meals
      .where('id')
      .equals(item.refId)
      .modify((m) => {
        m.useCount = (m.useCount ?? 0) + 1;
        m.lastUsed = now;
      });
  }
}

export async function logItem(date: string, meal: number, item: Item, planned = false): Promise<number> {
  const id = await db.entries.add({ ...item, date, meal, planned, createdAt: Date.now() });
  await touch(item);
  return id;
}

export async function updateEntry(id: number, patch: Partial<LogEntry>): Promise<void> {
  await db.entries.update(id, patch);
}

export async function deleteEntries(ids: number[]): Promise<void> {
  await db.entries.bulkDelete(ids);
}

export async function setPlanned(ids: number[], planned: boolean): Promise<void> {
  await db.transaction('rw', db.entries, async () => {
    for (const id of ids) await db.entries.update(id, { planned });
  });
}

/** Copy entries to another day (and optionally another meal). Future days are added as planned by default. */
export async function copyEntries(entries: LogEntry[], toDate: string, toMeal?: number, planned = toDate > todayStr()): Promise<number> {
  const now = Date.now();
  const rows: LogEntry[] = entries.map((e, i) => {
    const { id: _id, ...rest } = e;
    return { ...rest, date: toDate, meal: toMeal ?? e.meal, planned, createdAt: now + i };
  });
  await db.entries.bulkAdd(rows);
  return rows.length;
}

/** The most recently logged distinct items, for the "Recent" list. */
export async function recentItems(limit = 40): Promise<LogEntry[]> {
  const rows = await db.entries.orderBy('createdAt').reverse().limit(500).toArray();
  const seen = new Set<string>();
  const out: LogEntry[] = [];
  for (const r of rows) {
    if (r.kind === 'quick') continue;
    const key = r.refId ? `${r.kind}:${r.refId}` : `${r.kind}:${r.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

// ---------- foods ----------

export type NewFood = Omit<Food, 'id' | 'useCount' | 'lastUsed' | 'createdAt' | 'updatedAt'> & Partial<Food>;

/** Keep saved meals in sync when a food's nutrition changes. History in the diary is left as logged. */
async function refreshMealsForFood(food: Food): Promise<void> {
  const servings = foodServings(food);
  const meals = await db.meals.toArray();
  for (const m of meals) {
    let changed = false;
    const items = m.items.map((it) => {
      if (it.kind !== 'food' || it.refId !== food.id) return it;
      const s = servings.find((x) => x.label === it.servingLabel);
      if (!s) return it;
      changed = true;
      return { ...it, name: food.name, brand: food.brand, per: scale(food.nutrients, s.mult) };
    });
    if (changed) await db.meals.update(m.id!, { items, updatedAt: Date.now() });
  }
}

export async function saveFood(food: NewFood): Promise<number> {
  const now = Date.now();
  if (food.id) {
    const existing = await db.foods.get(food.id);
    const merged: Food = { ...(existing as Food), ...food, updatedAt: now } as Food;
    await db.foods.put(merged);
    await refreshMealsForFood(merged);
    return food.id;
  }
  if (food.sourceKey) {
    const existing = await db.foods.where('sourceKey').equals(food.sourceKey).first();
    if (existing) return existing.id!;
  }
  return db.foods.add({ useCount: 0, lastUsed: 0, ...food, createdAt: now, updatedAt: now } as Food);
}

export async function deleteFood(id: number): Promise<void> {
  await db.foods.delete(id);
}

export async function toggleFavoriteFood(id: number): Promise<void> {
  await db.foods.where('id').equals(id).modify((f) => {
    f.favorite = !f.favorite;
  });
}

// ---------- meals ----------

export type NewMeal = Omit<Meal, 'id' | 'useCount' | 'lastUsed' | 'createdAt' | 'updatedAt'> & Partial<Meal>;

export async function saveMeal(meal: NewMeal): Promise<number> {
  const now = Date.now();
  if (meal.id) {
    const existing = await db.meals.get(meal.id);
    await db.meals.put({ ...(existing as Meal), ...meal, updatedAt: now } as Meal);
    return meal.id;
  }
  return db.meals.add({ useCount: 0, lastUsed: 0, ...meal, createdAt: now, updatedAt: now } as Meal);
}

/**
 * Add the built-in starter meals, and their ingredients as foods. The earlier starter meals are removed unless
 * you edited or starred them, along with ingredients nothing else uses; diary entries keep their own copy of the
 * nutrition. Foods you already saved from USDA are reused, and meals whose name you already have are skipped,
 * so running it twice adds nothing.
 */
export async function addStarterMeals(): Promise<{ meals: number; foods: number; removed: number }> {
  const now = Date.now();
  return db.transaction('rw', db.foods, db.meals, db.kv, async () => {
    const old = (await db.meals.toArray()).filter(isOldStarterMeal);
    await db.meals.bulkDelete(old.map((m) => m.id!));

    const saved = new Map<string, Food>();
    let foods = 0;
    for (const sf of STARTER_FOODS) {
      const nf = starterFood(sf);
      let f = await db.foods.where('sourceKey').equals(nf.sourceKey!).first();
      if (!f) {
        const row = { useCount: 0, lastUsed: 0, ...nf, createdAt: now, updatedAt: now } as Food;
        f = { ...row, id: await db.foods.add(row) };
        foods++;
      } else {
        // Make sure the servings the meals use can be picked on the food you already have.
        const have = new Set(foodServings(f).map((s) => s.label));
        const missing = f.baseGrams === nf.baseGrams ? nf.extraServings.filter((s) => !have.has(s.label)) : [];
        if (missing.length) await db.foods.update(f.id!, { extraServings: [...f.extraServings, ...missing] });
      }
      saved.set(sf.key, f);
    }

    const kept = await db.meals.toArray();
    const have = new Set(kept.map((m) => m.name.trim().toLowerCase()));
    let meals = 0;
    for (const [i, m] of STARTER_MEALS.entries()) {
      if (have.has(m.name.toLowerCase())) continue;
      await db.meals.add({
        name: m.name,
        tag: m.slot,
        servings: m.serves,
        items: starterMealItems(m, saved),
        notes: m.notes,
        useCount: 0,
        lastUsed: 0,
        // Newest first in "Recent", so count down to list breakfasts first.
        createdAt: now - i,
        updatedAt: now - i,
      });
      meals++;
    }

    if (old.length) {
      const inUse = new Set(kept.flatMap((m) => m.items.map((it) => (it.kind === 'food' ? it.refId : undefined))));
      const leftover = await db.foods
        .where('sourceKey')
        .anyOf([...SET_1_FOODS.keys()])
        .filter((f) => f.name === SET_1_FOODS.get(f.sourceKey!) && !f.favorite && !f.useCount && !inUse.has(f.id))
        .primaryKeys();
      await db.foods.bulkDelete(leftover);
    }
    await db.kv.put({ key: 'starterMeals', value: STARTER_SET });
    return { meals, foods, removed: old.length };
  });
}

/** Don't offer this set of starter meals again. */
export async function dismissStarterMeals(): Promise<void> {
  await db.kv.put({ key: 'starterMeals', value: STARTER_SET });
}

export async function deleteMeal(id: number): Promise<void> {
  await db.meals.delete(id);
}

export async function toggleFavoriteMeal(id: number): Promise<void> {
  await db.meals.where('id').equals(id).modify((m) => {
    m.favorite = !m.favorite;
  });
}

// ---------- targets ----------

export async function saveDayType(dt: DayType): Promise<number> {
  if (dt.id) {
    await db.dayTypes.put(dt);
    return dt.id;
  }
  return db.dayTypes.add(dt);
}

/** Delete a day type, moving any weekdays or dates that used it to another one. */
export async function deleteDayType(id: number): Promise<boolean> {
  const all = await db.dayTypes.toArray();
  const fallback = all.find((d) => d.id !== id);
  if (!fallback) return false;
  const s = await getSettings();
  await db.transaction('rw', db.dayTypes, db.overrides, db.kv, async () => {
    await db.dayTypes.delete(id);
    await db.overrides.filter((o) => o.dayTypeId === id).delete();
    await db.kv.put({
      key: 'settings',
      value: { ...s, schedule: s.schedule.map((x) => (x === id ? fallback.id! : x)) },
    });
  });
  return true;
}

export async function setDayOverride(date: string, dayTypeId: number | null): Promise<void> {
  if (dayTypeId == null) await db.overrides.delete(date);
  else await db.overrides.put({ date, dayTypeId });
}

// ---------- weight ----------

export async function setWeight(date: string, kg: number): Promise<void> {
  await db.weights.put({ date, kg });
}

export async function deleteWeight(date: string): Promise<void> {
  await db.weights.delete(date);
}

// ---------- backup ----------

interface Backup {
  app: 'fuel';
  version: 1;
  exportedAt: string;
  foods: Food[];
  meals: Meal[];
  entries: LogEntry[];
  dayTypes: DayType[];
  overrides: { date: string; dayTypeId: number }[];
  weights: { date: string; kg: number }[];
  settings: Settings;
}

export async function exportAll(): Promise<string> {
  const backup: Backup = {
    app: 'fuel',
    version: 1,
    exportedAt: new Date().toISOString(),
    foods: await db.foods.toArray(),
    meals: await db.meals.toArray(),
    entries: await db.entries.toArray(),
    dayTypes: await db.dayTypes.toArray(),
    overrides: await db.overrides.toArray(),
    weights: await db.weights.toArray(),
    settings: await getSettings(),
  };
  return JSON.stringify(backup);
}

export async function importAll(json: string): Promise<{ entries: number; foods: number; meals: number }> {
  const b = JSON.parse(json) as Backup;
  if (b?.app !== 'fuel' || !Array.isArray(b.entries) || !Array.isArray(b.foods)) {
    throw new Error("This file isn't a Fuel backup.");
  }
  await db.transaction('rw', [db.foods, db.meals, db.entries, db.dayTypes, db.overrides, db.weights, db.kv], async () => {
    await Promise.all([db.foods.clear(), db.meals.clear(), db.entries.clear(), db.dayTypes.clear(), db.overrides.clear(), db.weights.clear()]);
    await db.foods.bulkAdd(b.foods);
    await db.meals.bulkAdd(b.meals ?? []);
    await db.entries.bulkAdd(b.entries);
    await db.dayTypes.bulkAdd(b.dayTypes ?? []);
    await db.overrides.bulkAdd(b.overrides ?? []);
    await db.weights.bulkAdd(b.weights ?? []);
    await db.kv.put({ key: 'settings', value: { ...DEFAULT_SETTINGS, ...b.settings } });
  });
  return { entries: b.entries.length, foods: b.foods.length, meals: (b.meals ?? []).length };
}

export async function eraseAll(): Promise<void> {
  await db.delete();
  location.reload();
}
