import type { Item, Nutrients, Serving } from './lib/nutrition';
import type { Activity, GoalKind, Sex } from './lib/tdee';
import type { UnitSystem } from './lib/units';

export type { Item, Nutrients, Serving };

export type FoodSource = 'custom' | 'usda' | 'off';

export interface Food {
  id?: number;
  name: string;
  brand?: string;
  source: FoodSource;
  /** "usda:12345" / "off:301762…" so the same database food is only saved once. */
  sourceKey?: string;
  barcode?: string;
  /** What `nutrients` describes, e.g. "100 g" or "bar (40 g)". */
  baseLabel: string;
  /** Grams in one base amount. When known, the food can also be logged in g and oz. */
  baseGrams?: number;
  nutrients: Nutrients;
  /** Other units, each a multiple of the base amount (e.g. "cup, chopped" = 1.48 × 100 g). */
  extraServings: Serving[];
  /** USDA foods: household portions (1 egg, 1 cup…) were fetched, so don't ask again. */
  portionsLoaded?: boolean;
  defaultServing?: string;
  lastServing?: string;
  lastQty?: number;
  favorite?: boolean;
  useCount: number;
  lastUsed: number;
  createdAt: number;
  updatedAt: number;
}

/** A saved meal or recipe: a list of ingredients that makes `servings` portions. */
export interface Meal {
  id?: number;
  name: string;
  servings: number;
  items: Item[];
  notes?: string;
  /** Breakfast, Lunch, Dinner or Snack: groups meals and suggests them for the matching diary meal. */
  tag?: string;
  favorite?: boolean;
  useCount: number;
  lastUsed: number;
  createdAt: number;
  updatedAt: number;
}

export interface LogEntry extends Item {
  id?: number;
  date: string; // YYYY-MM-DD
  meal: number; // index into settings.mealNames
  /** Planned (from the meal planner) but not eaten yet. Counts toward projections, not totals. */
  planned?: boolean;
  createdAt: number;
}

export interface DayType {
  id?: number;
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  /** How the targets were entered, so the editor reopens the same way. */
  mode: 'percent' | 'grams';
}

export interface DayOverride {
  date: string;
  dayTypeId: number;
}

export interface WeightEntry {
  date: string;
  kg: number;
}

export interface Profile {
  sex: Sex;
  birthYear: number;
  heightCm: number;
  activity: Activity;
  goal: GoalKind;
  /** kg per week; negative to lose. */
  ratePerWeekKg: number;
}

export interface Settings {
  units: UnitSystem;
  mealNames: string[];
  usdaKey: string;
  /** Day type id for each weekday, index 0 = Sunday. */
  schedule: number[];
  profile: Profile | null;
}

export const DEFAULT_MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
