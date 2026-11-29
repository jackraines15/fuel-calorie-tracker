// Pure helpers for turning foods and meals into loggable items.
import type { Food, Meal } from '../types';
import { scale, sumItems, type Item, type Nutrients, type Serving } from './nutrition';
import { G_PER_OZ } from './units';

export function foodServings(f: Pick<Food, 'baseLabel' | 'baseGrams' | 'extraServings'>): Serving[] {
  const list: Serving[] = [{ label: f.baseLabel, mult: 1 }, ...(f.extraServings ?? [])];
  if (f.baseGrams && f.baseGrams > 0) {
    list.push({ label: 'g', mult: 1 / f.baseGrams }, { label: 'oz', mult: G_PER_OZ / f.baseGrams });
  }
  const seen = new Set<string>();
  return list.filter((s) => {
    if (!s.label || !(s.mult > 0) || seen.has(s.label)) return false;
    seen.add(s.label);
    return true;
  });
}

/** Which serving and quantity to pre-fill when logging a food. */
export function defaultPortion(f: Food): { label: string; qty: number } {
  const servings = foodServings(f);
  const has = (l?: string) => !!l && servings.some((s) => s.label === l);
  if (has(f.lastServing)) return { label: f.lastServing!, qty: f.lastQty ?? 1 };
  const label = has(f.defaultServing) ? f.defaultServing! : servings[0].label;
  return { label, qty: label === 'g' ? 100 : 1 };
}

export function itemFromFood(f: Food, servingLabel: string, qty: number): Item {
  const servings = foodServings(f);
  const s = servings.find((x) => x.label === servingLabel) ?? servings[0];
  return {
    kind: 'food',
    refId: f.id,
    name: f.name,
    brand: f.brand,
    servingLabel: s.label,
    per: scale(f.nutrients, s.mult),
    qty,
  };
}

export function mealTotal(m: Pick<Meal, 'items'>): Nutrients {
  return sumItems(m.items);
}

export function mealPerServing(m: Pick<Meal, 'items' | 'servings'>): Nutrients {
  return scale(sumItems(m.items), 1 / (m.servings > 0 ? m.servings : 1));
}

export function itemFromMeal(m: Meal, qty: number): Item {
  return {
    kind: 'meal',
    refId: m.id,
    name: m.name,
    servingLabel: 'serving',
    per: mealPerServing(m),
    qty,
  };
}

export function quickItem(name: string, n: Nutrients): Item {
  return { kind: 'quick', name: name.trim() || 'Quick add', servingLabel: 'entry', per: n, qty: 1 };
}

/** Case-insensitive "every word appears somewhere" match. */
export function matchesQuery(text: string, query: string): boolean {
  const hay = text.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}
