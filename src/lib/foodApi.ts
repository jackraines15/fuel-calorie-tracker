// Free food databases:
//   USDA FoodData Central – generic foods + US branded foods (needs a free API key; DEMO_KEY is heavily rate limited)
//   Open Food Facts       – worldwide packaged foods, used for barcode lookups and brand search
// Results are converted to the app's Food shape with nutrients per 100 g (or 100 ml).
import type { NewFood } from '../data';
import { kcalFromMacros, round, type Nutrients, type Serving } from './nutrition';

const USDA = 'https://api.nal.usda.gov/fdc/v1';
const OFF = 'https://world.openfoodfacts.org/api/v2';
const OFF_SEARCH = 'https://search.openfoodfacts.org/search';

export const USDA_SIGNUP_URL = 'https://fdc.nal.usda.gov/api-key-signup';

export interface SearchHit {
  key: string;
  source: 'usda' | 'off';
  name: string;
  brand?: string;
  subtitle: string;
  /** Present when the search already returned full nutrition (USDA). */
  food?: NewFood;
  /** Open Food Facts barcode, fetched in full when tapped. */
  code?: string;
  fdcId?: number;
  usdaType?: string;
}

export class FoodApiError extends Error {}

// ---------- helpers ----------

/** Query string with %20 for spaces: USDA rejects '+' (what URLSearchParams produces). */
export function qs(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
}

/** "CHICKEN BREAST" → "Chicken Breast"; leaves mixed-case names alone. */
export function tidyName(s: string): string {
  const t = (s ?? '').trim().replace(/\s+/g, ' ');
  if (t && t === t.toUpperCase() && /[A-Z]/.test(t)) {
    return t.toLowerCase().replace(/(^|[\s(/-])([a-z])/g, (_m, p, c) => p + c.toUpperCase());
  }
  return t;
}

/** "1 cup, chopped" → "cup, chopped" so "2 cup, chopped" reads naturally. */
function stripOne(s: string): string {
  return s.replace(/^1\s+/, '').trim();
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);

// ---------- USDA ----------

interface UsdaNutrient {
  nutrientNumber?: string;
  unitName?: string;
  value?: number;
  amount?: number;
  nutrient?: { number?: string; unitName?: string };
}

export function usdaNutrients(list: UsdaNutrient[]): Nutrients {
  const byNum = new Map<string, { value: number; unit: string }>();
  for (const n of list ?? []) {
    const number = n.nutrientNumber ?? n.nutrient?.number;
    const value = n.value ?? n.amount;
    const unit = (n.unitName ?? n.nutrient?.unitName ?? '').toUpperCase();
    if (number && typeof value === 'number' && !byNum.has(number)) byNum.set(number, { value, unit });
  }
  const v = (k: string) => byNum.get(k)?.value;
  const protein = v('203') ?? 0;
  const fat = v('204') ?? 0;
  const carbs = v('205') ?? 0;
  const kcalEntry = ['208', '957', '958'].map((k) => byNum.get(k)).find((e) => e && e.unit === 'KCAL');
  const out: Nutrients = {
    kcal: kcalEntry ? kcalEntry.value : round(kcalFromMacros(protein, carbs, fat)),
    protein,
    carbs,
    fat,
  };
  const fiber = v('291');
  const sugar = v('269');
  const satFat = v('606');
  const sodium = v('307');
  if (fiber != null) out.fiber = fiber;
  if (sugar != null) out.sugar = sugar;
  if (satFat != null) out.satFat = satFat;
  if (sodium != null) out.sodium = sodium;
  return out;
}

interface UsdaPortion {
  amount?: number;
  gramWeight?: number;
  modifier?: string;
  portionDescription?: string;
  measureUnit?: { name?: string };
  disseminationText?: string;
}

export function usdaPortionToServing(p: UsdaPortion): Serving | null {
  const g = num(p.gramWeight);
  if (!g || g <= 0) return null;
  let core = '';
  if (p.disseminationText) core = stripOne(p.disseminationText);
  else {
    const unit = p.measureUnit?.name && p.measureUnit.name !== 'undetermined' ? p.measureUnit.name : '';
    const desc = p.portionDescription && !/not specified/i.test(p.portionDescription) ? stripOne(p.portionDescription) : '';
    core = [unit, p.modifier].filter(Boolean).join(', ') || desc;
    if (core && p.amount && p.amount !== 1 && !/^\d/.test(core)) core = `${p.amount} ${core}`;
  }
  if (!core || /not specified/i.test(core)) return null;
  return { label: `${core} (${round(g)} g)`, mult: g / 100 };
}

interface UsdaFood {
  fdcId: number;
  description: string;
  dataType: string;
  brandName?: string;
  brandOwner?: string;
  gtinUpc?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  foodNutrients: UsdaNutrient[];
  foodMeasures?: UsdaPortion[];
  foodPortions?: UsdaPortion[];
}

export function usdaToFood(f: UsdaFood): NewFood {
  const isMl = /^(ml|mlt)$/i.test(f.servingSizeUnit ?? '');
  const extra: Serving[] = [];
  let defaultServing: string | undefined;
  if (f.dataType === 'Branded' && f.servingSize) {
    const unit = isMl ? 'ml' : 'g';
    const household = f.householdServingFullText ? stripOne(f.householdServingFullText.toLowerCase()) : '';
    const label = `${household || 'serving'} (${round(f.servingSize)} ${unit})`;
    extra.push({ label, mult: f.servingSize / 100 });
    defaultServing = label;
  }
  for (const p of [...(f.foodMeasures ?? []), ...(f.foodPortions ?? [])]) {
    const s = usdaPortionToServing(p);
    if (s) extra.push(s);
  }
  if (!defaultServing) {
    // Prefer a natural unit named after the food: "banana (126 g)" for "Banana, raw".
    const desc = f.description.toLowerCase();
    const natural = extra.find((s) => {
      const word = s.label.toLowerCase().split(/[\s,(]/)[0].replace(/e?s$/, '');
      return word.length > 2 && desc.includes(word);
    });
    if (natural) defaultServing = natural.label;
  }
  if (isMl) extra.push({ label: 'ml', mult: 0.01 }, { label: 'fl oz', mult: 0.295735 });
  return {
    name: tidyName(f.description),
    brand: f.dataType === 'Branded' ? tidyName(f.brandName || f.brandOwner || '') || undefined : undefined,
    source: 'usda',
    sourceKey: `usda:${f.fdcId}`,
    barcode: f.gtinUpc || undefined,
    baseLabel: isMl ? '100 ml' : '100 g',
    baseGrams: isMl ? undefined : 100,
    nutrients: usdaNutrients(f.foodNutrients),
    extraServings: extra,
    defaultServing,
  };
}

async function usdaFetch(url: string, signal?: AbortSignal): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new FoodApiError("Couldn't reach the USDA database. Check your connection.");
  }
  if (res.status === 429) throw new FoodApiError('USDA hourly search limit reached. Add your own free API key in Settings → Food database.');
  if (res.status === 403) throw new FoodApiError('The USDA API key was rejected. Check it in Settings → Food database.');
  if (!res.ok) throw new FoodApiError(`USDA search failed (${res.status}).`);
  return res.json();
}

const TYPE_LABEL: Record<string, string> = {
  Foundation: 'Generic',
  'SR Legacy': 'Generic',
  'Survey (FNDDS)': 'Generic',
  Branded: 'Branded',
};

export async function searchUSDA(query: string, apiKey: string, signal?: AbortSignal): Promise<SearchHit[]> {
  const params = qs({
    api_key: apiKey || 'DEMO_KEY',
    query,
    pageSize: '40',
    dataType: 'Foundation,SR Legacy,Survey (FNDDS),Branded',
  });
  const data = await usdaFetch(`${USDA}/foods/search?${params}`, signal);
  const foods: UsdaFood[] = data.foods ?? [];
  const hits = foods.map((f): SearchHit => {
    const food = usdaToFood(f);
    const generic = f.dataType !== 'Branded';
    return {
      key: `usda:${f.fdcId}`,
      source: 'usda',
      name: food.name,
      brand: food.brand,
      subtitle: `${TYPE_LABEL[f.dataType] ?? f.dataType} · ${Math.round(food.nutrients.kcal)} cal per ${food.baseLabel}`,
      food,
      fdcId: f.fdcId,
      usdaType: generic ? 'generic' : 'branded',
    };
  });
  // Generic (whole) foods first: they're what you usually want for "banana" or "chicken breast".
  return [...hits.filter((h) => h.usdaType === 'generic'), ...hits.filter((h) => h.usdaType !== 'generic')];
}

/** SR Legacy / Foundation search results lack household portions; fetch them on demand. */
export async function fetchUsdaPortions(fdcId: number, apiKey: string): Promise<Serving[]> {
  const data = await usdaFetch(`${USDA}/food/${fdcId}?api_key=${encodeURIComponent(apiKey || 'DEMO_KEY')}`);
  return ((data.foodPortions ?? []) as UsdaPortion[]).map(usdaPortionToServing).filter((s): s is Serving => !!s);
}

// ---------- Open Food Facts ----------

interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string | string[];
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutrition_data_per?: string;
  nutriments?: Record<string, number | string | undefined>;
}

function offBrand(b: OffProduct['brands']): string | undefined {
  const first = Array.isArray(b) ? b[0] : b?.split(',')[0];
  const clean = first?.replace(/^[a-z]{2}:/, '').trim();
  return clean || undefined;
}

export function offToFood(p: OffProduct): NewFood | null {
  const n = p.nutriments ?? {};
  const name = (p.product_name_en || p.product_name || '').trim();
  if (!name) return null;
  const isMl = /ml/i.test(p.serving_quantity_unit ?? '');
  const servingQty = num(p.serving_quantity);

  const pick = (key: string, suffix: '_100g' | '_serving') => num(n[`${key}${suffix}`]);
  const has100 = pick('energy-kcal', '_100g') != null || pick('energy', '_100g') != null || pick('proteins', '_100g') != null;
  const suffix = has100 || !servingQty ? '_100g' : '_serving';

  const protein = pick('proteins', suffix) ?? 0;
  const carbs = pick('carbohydrates', suffix) ?? 0;
  const fat = pick('fat', suffix) ?? 0;
  const kj = pick('energy', suffix);
  const kcalRaw = pick('energy-kcal', suffix) ?? (kj != null ? kj / 4.184 : undefined);
  if (kcalRaw == null && !protein && !carbs && !fat) return null;

  const nutrients: Nutrients = { kcal: round(kcalRaw ?? kcalFromMacros(protein, carbs, fat), 1), protein, carbs, fat };
  const fiber = pick('fiber', suffix);
  const sugar = pick('sugars', suffix);
  const satFat = pick('saturated-fat', suffix);
  const sodiumG = pick('sodium', suffix);
  if (fiber != null) nutrients.fiber = fiber;
  if (sugar != null) nutrients.sugar = sugar;
  if (satFat != null) nutrients.satFat = satFat;
  if (sodiumG != null) nutrients.sodium = round(sodiumG * 1000);

  const unit = isMl ? 'ml' : 'g';
  const servingLabel = p.serving_size
    ? /\(/.test(p.serving_size)
      ? stripOne(p.serving_size)
      : `serving (${p.serving_size.trim()})`
    : servingQty
      ? `serving (${round(servingQty)} ${unit})`
      : undefined;

  let food: NewFood;
  if (suffix === '_serving') {
    // Only per-serving data: the serving is the base amount.
    food = {
      name,
      brand: offBrand(p.brands),
      source: 'off',
      baseLabel: servingLabel ?? 'serving',
      baseGrams: !isMl ? servingQty : undefined,
      nutrients,
      extraServings: [],
    };
  } else {
    const extra: Serving[] = [];
    if (servingLabel && servingQty) extra.push({ label: servingLabel, mult: servingQty / 100 });
    if (isMl) extra.push({ label: 'ml', mult: 0.01 }, { label: 'fl oz', mult: 0.295735 });
    food = {
      name,
      brand: offBrand(p.brands),
      source: 'off',
      baseLabel: isMl ? '100 ml' : '100 g',
      baseGrams: isMl ? undefined : 100,
      nutrients,
      extraServings: extra,
      defaultServing: servingLabel && servingQty ? servingLabel : undefined,
    };
  }
  if (p.code) {
    food.barcode = p.code;
    food.sourceKey = `off:${p.code}`;
  }
  return food;
}

const OFF_FIELDS = 'code,product_name,product_name_en,brands,serving_size,serving_quantity,serving_quantity_unit,nutrition_data_per,nutriments';

export async function fetchOffProduct(code: string, signal?: AbortSignal): Promise<NewFood | null> {
  let res: Response;
  try {
    res = await fetch(`${OFF}/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new FoodApiError("Couldn't reach Open Food Facts. Check your connection.");
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new FoodApiError(`Open Food Facts lookup failed (${res.status}).`);
  const data = await res.json();
  if (data.status !== 1 || !data.product) return null;
  return offToFood({ ...data.product, code: data.product.code ?? code });
}

export async function searchOFF(query: string, signal?: AbortSignal): Promise<SearchHit[]> {
  const params = qs({
    q: query,
    page_size: '25',
    langs: 'en',
    fields: 'code,product_name,product_name_en,brands,serving_size',
  });
  let res: Response;
  try {
    res = await fetch(`${OFF_SEARCH}?${params}`, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new FoodApiError("Couldn't reach Open Food Facts. Check your connection.");
  }
  if (!res.ok) throw new FoodApiError(`Open Food Facts search failed (${res.status}).`);
  const data = await res.json();
  return ((data.hits ?? []) as OffProduct[])
    .filter((h) => h.code && (h.product_name_en || h.product_name))
    .map((h) => ({
      key: `off:${h.code}`,
      source: 'off' as const,
      name: (h.product_name_en || h.product_name || '').trim(),
      brand: offBrand(h.brands),
      subtitle: `Open Food Facts${h.serving_size ? ` · serving ${h.serving_size}` : ''}`,
      code: h.code,
    }));
}

// ---------- barcode ----------

const stripZeros = (s: string) => s.replace(/^0+/, '');

/** Look a barcode up in Open Food Facts first, then USDA's branded foods. */
export async function lookupBarcode(code: string, usdaKey: string): Promise<NewFood | null> {
  const clean = code.replace(/\D/g, '');
  if (!clean) return null;
  let offError: unknown = null;
  try {
    const off = await fetchOffProduct(clean);
    if (off) return off;
  } catch (e) {
    offError = e;
  }
  try {
    const params = qs({ api_key: usdaKey || 'DEMO_KEY', query: clean, dataType: 'Branded', pageSize: '5' });
    const data = await usdaFetch(`${USDA}/foods/search?${params}`);
    const match = ((data.foods ?? []) as UsdaFood[]).find((f) => f.gtinUpc && stripZeros(f.gtinUpc) === stripZeros(clean));
    if (match) return { ...usdaToFood(match), barcode: clean };
  } catch (e) {
    if (offError) throw offError;
    throw e;
  }
  return null;
}
