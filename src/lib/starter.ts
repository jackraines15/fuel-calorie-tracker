// Turn the built-in starter meals into the app's foods and meal ingredients.
import type { NewFood } from '../data';
import type { Food, Meal } from '../types';
import { STARTER_FOODS, type StarterFood, type StarterMeal } from '../starterMeals';
import { foodServings } from './foods';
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
    brand: f.brand,
    source: f.fdcId ? 'usda' : 'custom',
    sourceKey: f.fdcId ? `usda:${f.fdcId}` : `starter:${f.key}`,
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
    const s = foodServings(starterFood(sf)).find((x) => x.label === it.serving);
    if (!s) throw new Error(`Unknown serving "${it.serving}" for ${sf.name}`);
    const food = saved.get(it.food);
    return { kind: 'food', refId: food?.id, name: food?.name ?? sf.name, brand: sf.brand, servingLabel: s.label, per: scale(sf.nutrients, s.mult), qty: it.qty };
  });
}

// ---------- replacing the first set ----------

/** Bump when the starter meals change, so they are offered again. Set 1 was stored as "added" or "dismissed". */
export const STARTER_SET = 2;

const SET_1_MEALS = new Set([
  'Veggie egg scramble & sourdough',
  'Greek yogurt overnight oats',
  'Egg white breakfast tacos',
  'Steak & egg potato hash',
  'Lox & egg sourdough toast',
  'Turkey burrito bowl',
  'Greek chicken bulgur bowl',
  'Beef, sweet potato & broccoli bowl',
  'Tuna quinoa power salad',
  'Chicken & broccoli whole-wheat pasta',
  'Salmon, potatoes, asparagus & Brussels sprouts',
  'Beef & broccoli stir-fry with brown rice',
  'Turkey meatballs & whole-wheat spaghetti',
  'Lemon herb chicken with barley & green beans',
  'Shrimp tacos with cabbage slaw',
  'Raspberry protein yogurt with chia',
  'Chocolate peanut butter protein yogurt',
  'Berry protein smoothie',
  'Apple pie protein yogurt',
  'Protein chia pudding with strawberries',
]);

/** Set 1 ingredients the current meals don't use: source key, and the name they were added under. */
export const SET_1_FOODS = new Map([
  ['usda:170894', 'Greek yogurt, plain nonfat'],
  ['usda:171320', 'Cinnamon, ground'],
  ['usda:175036', 'Corn tortillas'],
  ['usda:171985', 'Smoked salmon (lox)'],
  ['usda:172848', 'Ground turkey 99% lean, cooked'],
  ['usda:169704', 'Brown rice, cooked'],
  ['usda:168399', 'Sweet corn kernels, cooked'],
  ['usda:171477', 'Chicken breast, cooked'],
  ['usda:170287', 'Bulgur, cooked'],
  ['usda:168388', 'Artichoke hearts, cooked'],
  ['usda:173420', 'Feta cheese'],
  ['usda:174028', 'Ground beef 95% lean, cooked'],
  ['usda:171986', 'Tuna, light, canned in water, drained'],
  ['usda:168917', 'Quinoa, cooked'],
  ['usda:170017', 'Green peas, cooked'],
  ['usda:168421', 'Kale, raw'],
  ['usda:168910', 'Whole-wheat pasta, cooked'],
  ['usda:173692', 'Sockeye salmon, cooked'],
  ['usda:169209', 'Asparagus, cooked'],
  ['usda:174775', 'Flank steak, cooked'],
  ['usda:172851', 'Ground turkey 93% lean, cooked'],
  ['usda:170054', 'Tomato sauce, canned'],
  ['usda:169292', 'Zucchini, cooked'],
  ['usda:170285', 'Pearled barley, cooked'],
  ['usda:175180', 'Shrimp, cooked'],
  ['usda:169975', 'Cabbage, shredded'],
  ['usda:173180', 'Whey protein powder'],
  ['usda:169593', 'Cocoa powder, unsweetened'],
  ['usda:169414', 'Ground flaxseed'],
]);

/** A set 1 starter meal you never edited or starred, so it can be swapped for the new ones. */
export function isOldStarterMeal(m: Pick<Meal, 'name' | 'favorite' | 'createdAt' | 'updatedAt'>): boolean {
  return SET_1_MEALS.has(m.name) && !m.favorite && m.updatedAt === m.createdAt;
}
