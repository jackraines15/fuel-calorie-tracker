import { describe, expect, it } from 'vitest';
import { STARTER_FOODS, STARTER_MEALS } from '../starterMeals';
import { foodServings } from './foods';
import { scale, sumItems } from './nutrition';
import { isOldStarterMeal, MEAL_TAGS, sameTag, SET_1_FOODS, starterFood, starterMealItems } from './starter';

const meals = STARTER_MEALS.map((m) => ({
  m,
  n: scale(sumItems(starterMealItems(m)), 1 / m.serves),
  scoops: m.items.filter((i) => i.food === 'goldWhey').reduce((s, i) => s + i.qty, 0) / m.serves,
}));
const slot = (t: string) => meals.filter((x) => x.m.slot === t);

describe('Starter meals', () => {
  it('has 5 of each meal type, with unique names', () => {
    for (const t of MEAL_TAGS) expect(slot(t)).toHaveLength(5);
    expect(new Set(STARTER_MEALS.map((m) => m.name.toLowerCase())).size).toBe(20);
  });

  it('every breakfast + lunch + dinner + snack combination meets the daily rules', () => {
    let combos = 0;
    let lowKcal = Infinity;
    let highKcal = 0;
    for (const b of slot('Breakfast'))
      for (const l of slot('Lunch'))
        for (const d of slot('Dinner'))
          for (const s of slot('Snack')) {
            const day = [b, l, d, s];
            const sum = (k: 'kcal' | 'protein' | 'fiber') => day.reduce((t, x) => t + (x.n[k] ?? 0), 0);
            const label = day.map((x) => x.m.name).join(' + ');
            expect(sum('kcal'), label).toBeLessThan(2100);
            expect(sum('protein'), label).toBeGreaterThanOrEqual(170);
            expect(sum('fiber'), label).toBeGreaterThan(38);
            expect(day.reduce((t, x) => t + x.scoops, 0), label).toBeLessThanOrEqual(1);
            lowKcal = Math.min(lowKcal, sum('kcal'));
            highKcal = Math.max(highKcal, sum('kcal'));
            combos++;
          }
    expect(combos).toBe(625);
    // Not a steep crash diet either.
    expect(lowKcal).toBeGreaterThan(1800);
    expect(highKcal).toBeLessThan(2100);
  });

  it('puts the one scoop of protein powder in every snack and nowhere else', () => {
    for (const x of meals) expect(x.scoops, x.m.name).toBe(x.m.slot === 'Snack' ? 1 : 0);
  });

  it('leaves out pork and tuna, and only uses beans in two lunches', () => {
    for (const f of STARTER_FOODS) expect(f.name).not.toMatch(/pork|bacon|\bham\b|sausage|tuna/i);
    const beans = STARTER_FOODS.filter((f) => /\bbeans?\b|lentil|chickpea/i.test(f.name) && !/green beans/i.test(f.name)).map((f) => f.key);
    const withBeans = STARTER_MEALS.filter((m) => m.items.some((i) => beans.includes(i.food)));
    expect(withBeans.map((m) => m.slot)).toEqual(['Lunch', 'Lunch']);
  });

  it('uses servings that exist on the saved foods', () => {
    for (const m of STARTER_MEALS)
      for (const it of m.items) {
        const sf = STARTER_FOODS.find((f) => f.key === it.food)!;
        expect(sf, it.food).toBeTruthy();
        const labels = foodServings(starterFood(sf)).map((s) => s.label);
        expect(labels, `${m.name}: ${sf.name}`).toContain(it.serving);
      }
  });

  it('links ingredients to saved foods by id and name', () => {
    const egg = { id: 7, name: 'My eggs' };
    const meal = STARTER_MEALS.find((m) => m.items.some((i) => i.food === 'egg'))!;
    const items = starterMealItems(meal, new Map([['egg', egg]]));
    const e = items.find((i) => i.refId === 7)!;
    expect(e.name).toBe('My eggs');
    expect(e.servingLabel).toBe('large egg (50 g)');
    expect(e.per.kcal).toBeCloseTo(71.5);
  });

  it('converts ounces and keeps label foods apart from USDA ones', () => {
    const steak = STARTER_FOODS.find((f) => f.key === 'sirloin')!;
    const meal = STARTER_MEALS.find((m) => m.items.some((i) => i.food === 'sirloin' && i.serving === 'oz'))!;
    expect(starterMealItems(meal).find((i) => i.name === steak.name)!.per.kcal).toBeCloseTo(steak.nutrients.kcal * 0.2835, 1);
    const whey = starterFood(STARTER_FOODS.find((f) => f.key === 'goldWhey')!);
    expect(whey).toMatchObject({ source: 'custom', sourceKey: 'starter:goldWhey', brand: 'Optimum Nutrition' });
    expect(whey.nutrients.protein * whey.extraServings[0].mult).toBeCloseTo(24, 0);
  });

  it('only swaps out first-set meals you never edited or starred', () => {
    const old = { name: 'Greek chicken bulgur bowl', createdAt: 5, updatedAt: 5 };
    expect(isOldStarterMeal(old)).toBe(true);
    expect(isOldStarterMeal({ ...old, favorite: true })).toBe(false);
    expect(isOldStarterMeal({ ...old, updatedAt: 9 })).toBe(false);
    expect(isOldStarterMeal({ ...old, name: 'My chicken bowl' })).toBe(false);
    for (const m of STARTER_MEALS) expect(isOldStarterMeal({ ...old, name: m.name }), m.name).toBe(false);
    for (const f of STARTER_FOODS) expect(SET_1_FOODS.has(starterFood(f).sourceKey!), f.name).toBe(false);
  });

  it('matches meal types loosely', () => {
    expect(sameTag('Snack', 'Snacks')).toBe(true);
    expect(sameTag('breakfast', 'Breakfast')).toBe(true);
    expect(sameTag('Lunch', 'Dinner')).toBe(false);
    expect(sameTag(undefined, '')).toBe(false);
  });
});
