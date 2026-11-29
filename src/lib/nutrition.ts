// Core nutrition types and math. Everything here is pure so it can be unit tested.

export interface Nutrients {
  kcal: number;
  protein: number; // g
  carbs: number; // g
  fat: number; // g
  fiber?: number; // g
  sugar?: number; // g
  satFat?: number; // g
  sodium?: number; // mg
}

export const NUTRIENT_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'satFat', 'sodium'] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export const NUTRIENT_META: Record<NutrientKey, { label: string; unit: string }> = {
  kcal: { label: 'Calories', unit: '' },
  protein: { label: 'Protein', unit: 'g' },
  carbs: { label: 'Carbs', unit: 'g' },
  fat: { label: 'Fat', unit: 'g' },
  fiber: { label: 'Fiber', unit: 'g' },
  sugar: { label: 'Sugar', unit: 'g' },
  satFat: { label: 'Saturated fat', unit: 'g' },
  sodium: { label: 'Sodium', unit: 'mg' },
};

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 };

/** A unit you can log a food in, e.g. "g", "cup, chopped", "serving (30 g)". */
export interface Serving {
  label: string;
  /** How many of the food's base amounts one of these servings is. */
  mult: number;
}

/**
 * Anything with a quantity: a diary entry, a meal ingredient.
 * `per` is the nutrition for ONE `servingLabel`, captured when it was logged,
 * so editing a food later never rewrites your history.
 */
export interface Item {
  kind: 'food' | 'meal' | 'quick';
  refId?: number;
  name: string;
  brand?: string;
  servingLabel: string;
  per: Nutrients;
  qty: number;
}

export function scale(n: Nutrients, factor: number): Nutrients {
  const out: Nutrients = { kcal: n.kcal * factor, protein: n.protein * factor, carbs: n.carbs * factor, fat: n.fat * factor };
  for (const k of ['fiber', 'sugar', 'satFat', 'sodium'] as const) {
    if (n[k] != null) out[k] = (n[k] as number) * factor;
  }
  return out;
}

export function add(a: Nutrients, b: Nutrients): Nutrients {
  const out: Nutrients = { kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat };
  for (const k of ['fiber', 'sugar', 'satFat', 'sodium'] as const) {
    if (a[k] != null || b[k] != null) out[k] = (a[k] ?? 0) + (b[k] ?? 0);
  }
  return out;
}

export function itemTotal(item: Pick<Item, 'per' | 'qty'>): Nutrients {
  return scale(item.per, item.qty);
}

export function sumItems(items: Pick<Item, 'per' | 'qty'>[]): Nutrients {
  return items.reduce<Nutrients>((acc, it) => add(acc, itemTotal(it)), { ...ZERO });
}

/** Calories implied by macros (Atwater 4/4/9). */
export function kcalFromMacros(protein: number, carbs: number, fat: number): number {
  return protein * 4 + carbs * 4 + fat * 9;
}

/** Share of calories from each macro, 0–100. Uses macro calories as the denominator so it always sums to ~100. */
export function macroSplit(n: Pick<Nutrients, 'protein' | 'carbs' | 'fat'>): { protein: number; carbs: number; fat: number } {
  const p = n.protein * 4;
  const c = n.carbs * 4;
  const f = n.fat * 9;
  const total = p + c + f;
  if (total <= 0) return { protein: 0, carbs: 0, fat: 0 };
  return { protein: (p / total) * 100, carbs: (c / total) * 100, fat: (f / total) * 100 };
}

/** Parse what someone typed into a number field: "1.5", "1,5", "1/2", "1 1/2". */
export function parseQty(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!s) return null;
  const mixed = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const d = Number(mixed[3]);
    return d ? Number(mixed[1]) + Number(mixed[2]) / d : null;
  }
  const frac = s.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
  if (frac) {
    const d = Number(frac[2]);
    return d ? Number(frac[1]) / d : null;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function round(n: number, digits = 0): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Format grams: one decimal below 10, whole numbers above. */
export function fmtG(n: number | undefined): string {
  if (n == null || !Number.isFinite(n)) return '0';
  const a = Math.abs(n);
  if (a > 0 && a < 10) return String(round(n, 1));
  return String(Math.round(n));
}

export function fmtKcal(n: number | undefined): string {
  if (n == null || !Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

export function fmtQty(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (Number.isInteger(n)) return String(n);
  return String(round(n, 2));
}

/** "150 g", "2 serving (30 g)", "1.5 cup, chopped", "100 g", "2 × 100 g" */
export function fmtServing(qty: number, label: string): string {
  if (/^\d/.test(label)) return qty === 1 ? label : `${fmtQty(qty)} × ${label}`;
  return `${fmtQty(qty)} ${label}`;
}
