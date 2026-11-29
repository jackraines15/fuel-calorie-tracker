import { describe, expect, it } from 'vitest';
import { macroSplit, parseQty, scale, sumItems, fmtG, fmtServing } from './nutrition';
import { adaptiveTdee, bmr, goalCalories, gramsFromBodyweight, gramsFromPercents, tdee } from './tdee';
import { addDays, startOfWeek, fmtDayLabel, daysBetween } from './dates';
import { defaultPortion, foodServings, itemFromFood, itemFromMeal, mealPerServing, matchesQuery } from './foods';
import { offToFood, qs, tidyName, usdaNutrients, usdaPortionToServing, usdaToFood } from './foodApi';
import { cmToFtIn, ftInToCm, kgToLb, lbToKg } from './units';
import type { Food, Meal } from '../types';

const oats: Food = {
  id: 1,
  name: 'Oats',
  source: 'custom',
  baseLabel: 'cup (80 g)',
  baseGrams: 80,
  nutrients: { kcal: 300, protein: 10, carbs: 54, fat: 5, fiber: 8 },
  extraServings: [],
  useCount: 0,
  lastUsed: 0,
  createdAt: 0,
  updatedAt: 0,
};

describe('nutrition math', () => {
  it('scales and sums items, keeping optional nutrients', () => {
    const total = sumItems([
      { per: { kcal: 100, protein: 10, carbs: 5, fat: 2, fiber: 1 }, qty: 2 },
      { per: { kcal: 50, protein: 0, carbs: 12, fat: 0 }, qty: 1 },
    ]);
    expect(total).toEqual({ kcal: 250, protein: 20, carbs: 22, fat: 4, fiber: 2 });
    expect(scale({ kcal: 100, protein: 1, carbs: 1, fat: 1 }, 0.5).kcal).toBe(50);
  });

  it('parses decimals, commas and fractions', () => {
    expect(parseQty('1.5')).toBe(1.5);
    expect(parseQty('1,5')).toBe(1.5);
    expect(parseQty('1/2')).toBe(0.5);
    expect(parseQty('1 1/2')).toBe(1.5);
    expect(parseQty('')).toBeNull();
    expect(parseQty('abc')).toBeNull();
  });

  it('computes a macro split that sums to 100', () => {
    const s = macroSplit({ protein: 150, carbs: 200, fat: 67 });
    expect(Math.round(s.protein + s.carbs + s.fat)).toBe(100);
    expect(macroSplit({ protein: 0, carbs: 0, fat: 0 }).protein).toBe(0);
  });

  it('formats grams and servings', () => {
    expect(fmtG(4.26)).toBe('4.3');
    expect(fmtG(42.6)).toBe('43');
    expect(fmtServing(150, 'g')).toBe('150 g');
    expect(fmtServing(1, '100 g')).toBe('100 g');
    expect(fmtServing(2, '100 g')).toBe('2 × 100 g');
    expect(fmtServing(1.5, 'cup, chopped')).toBe('1.5 cup, chopped');
  });

  it('encodes query strings with %20 (USDA rejects +)', () => {
    expect(qs({ dataType: 'SR Legacy,Survey (FNDDS)', q: 'a&b' })).toBe('dataType=SR%20Legacy%2CSurvey%20(FNDDS)&q=a%26b');
  });
});

describe('energy and macros', () => {
  it('matches Mifflin–St Jeor', () => {
    // 80 kg, 180 cm, 30 y male: 800 + 1125 − 150 + 5 = 1780
    expect(bmr('male', 80, 180, 30)).toBe(1780);
    expect(bmr('female', 60, 165, 30)).toBeCloseTo(600 + 1031.25 - 150 - 161);
    expect(tdee('male', 80, 180, 30, 'moderate')).toBeCloseTo(1780 * 1.55);
  });

  it('applies a deficit and a safety floor', () => {
    // 0.5 kg/week loss ≈ 550 kcal/day deficit
    expect(goalCalories(2759, -0.5, 'male')).toBe(2210);
    expect(goalCalories(1400, -1, 'female')).toBe(1200);
  });

  it('converts calories and percents to grams', () => {
    expect(gramsFromPercents(2000, 30, 40, 30)).toEqual({ protein: 150, carbs: 200, fat: 67 });
    const g = gramsFromBodyweight(2200, 80, 2, 25);
    expect(g.protein).toBe(160);
    expect(g.fat).toBe(61);
    expect(g.protein * 4 + g.carbs * 4 + g.fat * 9).toBeGreaterThan(2190);
  });

  it('estimates adaptive TDEE from intake and a weight trend', () => {
    const intake = Array.from({ length: 21 }, (_, i) => ({ date: addDays('2026-01-01', i), kcal: 2000 }));
    // losing 0.5 kg/week steadily
    const weights = Array.from({ length: 21 }, (_, i) => ({ date: addDays('2026-01-01', i), kg: 80 - (0.5 / 7) * i }));
    const est = adaptiveTdee(intake, weights)!;
    expect(est.tdee).toBe(2550);
    expect(est.slopeKgPerWeek).toBeCloseTo(-0.5);
    expect(adaptiveTdee(intake.slice(0, 5), weights)).toBeNull();
  });
});

describe('dates and units', () => {
  it('handles month boundaries and Monday weeks', () => {
    expect(addDays('2026-11-29', 3)).toBe('2026-12-02');
    expect(startOfWeek('2026-11-29')).toBe('2026-11-23'); // Sunday → previous Monday
    expect(startOfWeek('2026-11-30')).toBe('2026-11-30');
    expect(daysBetween('2026-11-29', '2026-12-06')).toBe(7);
    expect(fmtDayLabel('2026-11-28', '2026-11-29')).toBe('Yesterday');
  });

  it('converts body units', () => {
    expect(lbToKg(kgToLb(70))).toBeCloseTo(70);
    expect(cmToFtIn(ftInToCm(5, 11))).toEqual({ ft: 5, inch: 11 });
  });
});

describe('foods and meals', () => {
  it('adds g and oz servings when grams are known', () => {
    const labels = foodServings(oats).map((s) => s.label);
    expect(labels).toEqual(['cup (80 g)', 'g', 'oz']);
    const item = itemFromFood(oats, 'g', 40);
    expect(item.per.kcal * item.qty).toBeCloseTo(150);
  });

  it('remembers the last portion used', () => {
    expect(defaultPortion(oats)).toEqual({ label: 'cup (80 g)', qty: 1 });
    expect(defaultPortion({ ...oats, lastServing: 'g', lastQty: 60 })).toEqual({ label: 'g', qty: 60 });
    expect(defaultPortion({ ...oats, lastServing: 'gone', lastQty: 3 })).toEqual({ label: 'cup (80 g)', qty: 1 });
  });

  it('divides a recipe into servings', () => {
    const meal: Meal = {
      id: 3,
      name: 'Overnight oats',
      servings: 2,
      items: [itemFromFood(oats, 'cup (80 g)', 2)],
      useCount: 0,
      lastUsed: 0,
      createdAt: 0,
      updatedAt: 0,
    };
    expect(mealPerServing(meal).kcal).toBe(300);
    const logged = itemFromMeal(meal, 1.5);
    expect(logged.per.kcal * logged.qty).toBe(450);
  });

  it('matches every search word', () => {
    expect(matchesQuery('Chobani Greek Yogurt', 'greek chob')).toBe(true);
    expect(matchesQuery('Chobani Greek Yogurt', 'skyr')).toBe(false);
  });
});

describe('food database parsing', () => {
  it('tidies all-caps names', () => {
    expect(tidyName('CHICKEN BREAST')).toBe('Chicken Breast');
    expect(tidyName('Greek yogurt')).toBe('Greek yogurt');
  });

  it('reads USDA nutrients, falling back to Atwater energy', () => {
    const n = usdaNutrients([
      { nutrientNumber: '203', unitName: 'G', value: 16.4 },
      { nutrientNumber: '204', unitName: 'G', value: 2.46 },
      { nutrientNumber: '205', unitName: 'G', value: 3.1 },
      { nutrientNumber: '957', unitName: 'KCAL', value: 100 },
      { nutrientNumber: '307', unitName: 'MG', value: 900 },
    ]);
    expect(n).toMatchObject({ kcal: 100, protein: 16.4, fat: 2.46, carbs: 3.1, sodium: 900 });
  });

  it('builds servings from USDA branded and survey foods', () => {
    const branded = usdaToFood({
      fdcId: 1,
      description: 'GREEK YOGURT',
      dataType: 'Branded',
      brandName: 'ACME',
      servingSize: 170,
      servingSizeUnit: 'g',
      householdServingFullText: '1 CONTAINER',
      foodNutrients: [{ nutrientNumber: '208', unitName: 'KCAL', value: 59 }],
    });
    expect(branded.defaultServing).toBe('container (170 g)');
    expect(branded.extraServings[0].mult).toBeCloseTo(1.7);
    expect(branded.brand).toBe('Acme');
    expect(usdaPortionToServing({ disseminationText: '1 cup, mashed', gramWeight: 225 })).toEqual({ label: 'cup, mashed (225 g)', mult: 2.25 });
    expect(usdaPortionToServing({ disseminationText: 'Quantity not specified', gramWeight: 140 })).toBeNull();
    expect(usdaPortionToServing({ amount: 1, modifier: 'cup, sliced', measureUnit: { name: 'undetermined' }, gramWeight: 150 })?.label).toBe('cup, sliced (150 g)');
  });

  it('converts an Open Food Facts product (sodium g → mg)', () => {
    const f = offToFood({
      code: '3017624010701',
      product_name: 'Nutella',
      brands: 'Ferrero',
      serving_size: '15 g',
      serving_quantity: 15,
      nutriments: { 'energy-kcal_100g': 539, proteins_100g: 6.3, carbohydrates_100g: 57.5, fat_100g: 30.9, sodium_100g: 0.043 },
    })!;
    expect(f.nutrients).toMatchObject({ kcal: 539, protein: 6.3, sodium: 43 });
    expect(f.defaultServing).toBe('serving (15 g)');
    expect(f.extraServings[0].mult).toBeCloseTo(0.15);
    expect(f.sourceKey).toBe('off:3017624010701');
    expect(offToFood({ product_name: 'Empty', nutriments: {} })).toBeNull();
  });
});
