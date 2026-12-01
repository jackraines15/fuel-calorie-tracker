// Turn the built-in starter meals into the app's foods and meal ingredients.
import type { NewFood } from '../data';
import type { Food } from '../types';
import { STARTER_FOODS, type StarterFood, type StarterMeal } from '../starterMeals';
import { scale, type Item } from './nutrition';

export const MEAL_TAGS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const;

/** Case-insensitive, and "Snacks" matches "Snack". Empty never matches. */
export function sameTag(a?: string, b?: string): boolean {
  const norm = (s?: string) => (s ?? '').trim().toLowerCase().replace(/s$/, '');
  return !!norm(a) && norm(a) === norm(b);
}

const byKey = new Map(STARTER_FOODS.map((f) => [f.key, f]));

export function starterFood(f: StarterFood): NewFood {
  const extraServings = f.servings.map((s) => ({ label: s.label, mult: s.grams / 100 }));
  return {
    name: f.name,
    source: 'usda',
    sourceKey: `usda:${f.fdcId}`,
    baseLabel: '100 g',
    baseGrams: 100,
    nutrients: { ...f.nutrients },
    extraServings,
    defaultServing: extraServings[0]?.label,
    // Servings above are hand-picked; don't add USDA's long list on top.
    portionsLoaded: true,
  };
}

/** A starter meal's ingredients as items, linked to the saved copy of each food when there is one. */
export function starterMealItems(meal: StarterMeal, saved: Map<string, Pick<Food, 'id' | 'name'>> = new Map()): Item[] {
  return meal.items.map((it) => {
    const sf = byKey.get(it.food);
    if (!sf) throw new Error(`Unknown starter food: ${it.food}`);
    const food = saved.get(it.food);
    const base = { kind: 'food' as const, refId: food?.id, name: food?.name ?? sf.name };
    if ('serving' in it) {
      const s = sf.servings.find((x) => x.label === it.serving);
      if (!s) throw new Error(`Unknown serving "${it.serving}" for ${sf.name}`);
      return { ...base, servingLabel: s.label, per: scale(sf.nutrients, s.grams / 100), qty: it.qty };
    }
    return { ...base, servingLabel: 'g', per: scale(sf.nutrients, 1 / 100), qty: it.grams };
  });
}
