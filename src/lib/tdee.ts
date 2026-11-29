// Energy expenditure, goal and macro calculations.

export type Sex = 'male' | 'female';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'very';
export type GoalKind = 'lose' | 'maintain' | 'gain';

export const ACTIVITY: Record<Activity, { label: string; detail: string; factor: number }> = {
  sedentary: { label: 'Sedentary', detail: 'Desk job, little exercise', factor: 1.2 },
  light: { label: 'Lightly active', detail: 'Exercise 1–3 days/week', factor: 1.375 },
  moderate: { label: 'Moderately active', detail: 'Exercise 3–5 days/week', factor: 1.55 },
  active: { label: 'Very active', detail: 'Hard exercise 6–7 days/week', factor: 1.725 },
  very: { label: 'Athlete', detail: 'Physical job + training', factor: 1.9 },
};

export const KCAL_PER_KG = 7700; // ≈ 3500 kcal per lb of body weight

/** Mifflin–St Jeor resting metabolic rate. */
export function bmr(sex: Sex, kg: number, cm: number, age: number): number {
  return 10 * kg + 6.25 * cm - 5 * age + (sex === 'male' ? 5 : -161);
}

export function tdee(sex: Sex, kg: number, cm: number, age: number, activity: Activity): number {
  return bmr(sex, kg, cm, age) * ACTIVITY[activity].factor;
}

/**
 * Daily calorie target for a weekly rate of change in kg (negative = loss).
 * Never goes below a safety floor (1200 F / 1500 M).
 */
export function goalCalories(tdeeKcal: number, kgPerWeek: number, sex: Sex): number {
  const target = tdeeKcal + (kgPerWeek * KCAL_PER_KG) / 7;
  const floor = sex === 'male' ? 1500 : 1200;
  return Math.max(floor, Math.round(target / 10) * 10);
}

export interface MacroPreset {
  id: string;
  label: string;
  detail: string;
  protein: number; // % of calories
  carbs: number;
  fat: number;
}

export const MACRO_PRESETS: MacroPreset[] = [
  { id: 'balanced', label: 'Balanced', detail: '30 / 40 / 30', protein: 30, carbs: 40, fat: 30 },
  { id: 'highProtein', label: 'High protein', detail: '40 / 35 / 25', protein: 40, carbs: 35, fat: 25 },
  { id: 'lowCarb', label: 'Lower carb', detail: '40 / 25 / 35', protein: 40, carbs: 25, fat: 35 },
  { id: 'endurance', label: 'Endurance', detail: '25 / 55 / 20', protein: 25, carbs: 55, fat: 20 },
  { id: 'keto', label: 'Keto', detail: '25 / 5 / 70', protein: 25, carbs: 5, fat: 70 },
];

export interface MacroGrams {
  protein: number;
  carbs: number;
  fat: number;
}

/** Calories + % split → grams, rounded to whole grams. */
export function gramsFromPercents(kcal: number, pPct: number, cPct: number, fPct: number): MacroGrams {
  return {
    protein: Math.round((kcal * pPct) / 100 / 4),
    carbs: Math.round((kcal * cPct) / 100 / 4),
    fat: Math.round((kcal * fPct) / 100 / 9),
  };
}

/**
 * "Protein first" approach: protein by body weight, fat as % of calories,
 * carbs fill the rest. `proteinPerKg` of 2.0 ≈ 0.9 g per lb.
 */
export function gramsFromBodyweight(kcal: number, kg: number, proteinPerKg: number, fatPct: number): MacroGrams {
  const protein = Math.round(kg * proteinPerKg);
  const fat = Math.round((kcal * fatPct) / 100 / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { protein, carbs, fat };
}

export function ageFromBirthYear(year: number, now = new Date()): number {
  return now.getFullYear() - year;
}

/**
 * Estimate real-world TDEE from what you logged and how your weight moved:
 * TDEE ≈ average intake − (weight trend in kg/day × 7700).
 * Uses a least-squares slope so single noisy weigh-ins don't dominate.
 */
export function adaptiveTdee(
  intake: { date: string; kcal: number }[],
  weights: { date: string; kg: number }[],
): { tdee: number; slopeKgPerWeek: number; days: number } | null {
  if (intake.length < 10 || weights.length < 4) return null;
  const avgIntake = intake.reduce((s, d) => s + d.kcal, 0) / intake.length;
  const t0 = new Date(weights[0].date).getTime();
  const xs = weights.map((w) => (new Date(w.date).getTime() - t0) / 86400000);
  const ys = weights.map((w) => w.kg);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den; // kg per day
  const span = xs[n - 1] - xs[0];
  if (span < 10) return null;
  return { tdee: Math.round(avgIntake - slope * KCAL_PER_KG), slopeKgPerWeek: slope * 7, days: intake.length };
}
