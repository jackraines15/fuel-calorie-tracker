import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { deleteEntries, logItem, saveFood, toggleFavoriteFood, updateEntry, type NewFood } from '../data';
import { useEntries, useSettings, useTarget } from '../hooks';
import { type Nav, useNav } from '../nav';
import { foodServings, defaultPortion, mealPerServing } from '../lib/foods';
import { fetchUsdaPortions, naturalServing, usdaPortionsNeeded } from '../lib/foodApi';
import { add, fmtG, fmtKcal, fmtServing, itemTotal, scale, sumItems, NUTRIENT_META, type Item, type Nutrients, type Serving } from '../lib/nutrition';
import { fmtDayLabel, todayStr } from '../lib/dates';
import type { Food, LogEntry, Meal } from '../types';
import { Icon, NumInput, Screen, Segmented, SelectField, SplitBar } from '../ui';
import { FoodEditorScreen } from './FoodEditor';
import { MealEditorScreen } from './MealEditor';
import { QuickAddScreen } from './QuickAdd';
import { SettingsScreen } from './Settings';

export type Subject = { type: 'food'; food: NewFood | Food } | { type: 'meal'; meal: Meal };

export type DetailTarget =
  /** Log a new diary entry, then close `popCount` screens. */
  | { kind: 'log'; date: string; meal: number; popCount?: number }
  /** Edit an existing diary entry. */
  | { kind: 'entry'; entry: LogEntry }
  /** Choose a portion for a meal ingredient. */
  | { kind: 'pick'; onPick: (item: Item) => void; popCount: number; initial?: Item; onRemove?: () => void };

interface Option {
  label: string;
  per: Nutrients;
}

/** A stand-in food built from a logged item, used when the original food was deleted. */
export function snapshotFood(item: Item): NewFood {
  return { name: item.name, brand: item.brand, source: 'custom', baseLabel: item.servingLabel, nutrients: item.per, extraServings: [] };
}

export async function subjectForItem(item: Item): Promise<Subject> {
  if (item.kind === 'food' && item.refId) {
    const f = await db.foods.get(item.refId);
    if (f) return { type: 'food', food: f };
  }
  if (item.kind === 'meal' && item.refId) {
    const m = await db.meals.get(item.refId);
    if (m) return { type: 'meal', meal: m };
  }
  return { type: 'food', food: snapshotFood(item) };
}

/** Open the right editor for a diary entry. */
export async function openEntry(nav: Nav, entry: LogEntry): Promise<void> {
  if (entry.kind === 'quick') {
    nav.push(<QuickAddScreen entry={entry} />);
    return;
  }
  const subject = await subjectForItem(entry);
  nav.push(<FoodDetailScreen subject={subject} target={{ kind: 'entry', entry }} />);
}

export function FoodDetailScreen({ subject, target }: { subject: Subject; target: DetailTarget }) {
  const nav = useNav();
  const settings = useSettings();
  const mealNames = settings?.mealNames ?? [];

  // The food may get swapped for an already-saved copy, or gain household portions from USDA.
  const [food, setFood] = useState<NewFood | Food | null>(subject.type === 'food' ? subject.food : null);
  const liveFood = useLiveQuery(() => (food && 'id' in food && food.id ? db.foods.get(food.id) : undefined), [food && 'id' in food ? food.id : 0]);
  const liveMeal = useLiveQuery(() => (subject.type === 'meal' && subject.meal.id ? db.meals.get(subject.meal.id) : undefined), []);
  const curFood = liveFood ?? food;
  const meal = subject.type === 'meal' ? (liveMeal ?? subject.meal) : null;

  const initialItem = target.kind === 'entry' ? target.entry : target.kind === 'pick' ? target.initial : undefined;
  const initialPortion = useMemo(() => {
    if (initialItem) return { label: initialItem.servingLabel, qty: initialItem.qty };
    if (subject.type === 'food') {
      const f = subject.food as Food;
      return defaultPortion({ ...f, useCount: f.useCount ?? 0 });
    }
    return { label: 'serving', qty: 1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [label, setLabel] = useState(initialPortion.label);
  const [qty, setQty] = useState<number | null>(initialPortion.qty);
  const [busy, setBusy] = useState(false);
  /** Set once you change the serving or amount, so late-arriving portions don't overwrite your choice. */
  const touched = useRef(false);
  const [portions, setPortions] = useState<'idle' | 'loading' | 'error'>('idle');
  const [portionsTry, setPortionsTry] = useState(0);
  const [portionsError, setPortionsError] = useState('');

  const isEntry = target.kind === 'entry';
  const baseDate = target.kind === 'log' ? target.date : target.kind === 'entry' ? target.entry.date : todayStr();
  const [mealIdx, setMealIdx] = useState(target.kind === 'log' ? target.meal : target.kind === 'entry' ? target.entry.meal : 0);
  const [planned, setPlanned] = useState(target.kind === 'entry' ? !!target.entry.planned : baseDate > todayStr());

  // null until settings load; '' when no key is saved.
  const usdaKey = settings ? (settings.usdaKey ?? '') : null;
  useEffect(() => {
    if (subject.type !== 'food' || usdaKey == null) return;
    let cancelled = false;
    (async () => {
      let cur: NewFood | Food = subject.food;
      // Swap in a previously saved copy of a database food (keeps your last portion & favorites).
      if (!('id' in cur && cur.id) && cur.sourceKey) {
        const saved = await db.foods.where('sourceKey').equals(cur.sourceKey).first();
        if (cancelled) return;
        if (saved) {
          cur = saved;
          setFood(saved);
          if (!initialItem && !touched.current) {
            const p = defaultPortion(saved);
            setLabel(p.label);
            setQty(p.qty);
          }
        }
      }
      // USDA generic foods: household measures (1 egg, 1 cup…) need a second request.
      // Saved foods are included, so a food first saved while this request failed still gets them.
      const fdcId = usdaPortionsNeeded(cur);
      if (!fdcId) return;
      setPortions('loading');
      let fetched: Serving[];
      try {
        fetched = await fetchUsdaPortions(fdcId, usdaKey);
      } catch (e) {
        if (!cancelled) {
          setPortionsError((e as Error).message);
          setPortions('error');
        }
        return;
      }
      if (cancelled) return;
      setPortions('idle');
      const have = cur.extraServings ?? [];
      const extraServings = [...have, ...fetched.filter((p) => !have.some((s) => s.label === p.label))];
      const defaultServing = cur.defaultServing ?? naturalServing(cur.name, extraServings);
      const patch = { extraServings, defaultServing, portionsLoaded: true };
      if ('id' in cur && cur.id) await db.foods.update(cur.id, patch);
      setFood((x) => (x ? { ...x, ...patch } : x));
      // Show "1 egg" rather than "100 g", unless you're editing an entry or already changed the portion.
      if (defaultServing && !initialItem && !touched.current) {
        setLabel(defaultServing);
        setQty(1);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usdaKey, portionsTry]);

  const options: Option[] = useMemo(() => {
    let list: Option[];
    if (meal) list = [{ label: 'serving', per: mealPerServing(meal) }];
    else if (curFood) list = foodServings(curFood).map((s) => ({ label: s.label, per: scale(curFood.nutrients, s.mult) }));
    else list = [];
    if (initialItem && !list.some((o) => o.label === initialItem.servingLabel)) {
      list = [{ label: initialItem.servingLabel, per: initialItem.per }, ...list];
    }
    return list;
  }, [meal, curFood, initialItem]);

  const option = options.find((o) => o.label === label) ?? options[0];
  const amount = qty ?? 0;
  const total = option ? scale(option.per, amount) : { kcal: 0, protein: 0, carbs: 0, fat: 0 };

  const name = meal ? meal.name : (curFood?.name ?? '');
  const brand = meal ? undefined : curFood?.brand;
  const savedFoodId = curFood && 'id' in curFood ? curFood.id : undefined;

  // ---- remaining-for-the-day preview (diary only) ----
  const dayEntries = useEntries(baseDate);
  const dayTarget = useTarget(baseDate);
  const after = useMemo(() => {
    if (target.kind === 'pick' || !dayEntries || !dayTarget) return null;
    const others = dayEntries.filter((e) => !(isEntry && e.id === (target as { entry: LogEntry }).entry.id));
    const used = add(sumItems(others), total);
    return {
      kcal: dayTarget.kcal - used.kcal,
      protein: dayTarget.protein - used.protein,
      carbs: dayTarget.carbs - used.carbs,
      fat: dayTarget.fat - used.fat,
    };
  }, [dayEntries, dayTarget, total, target, isEntry]);

  async function ensureFoodId(): Promise<number | undefined> {
    if (meal) return meal.id;
    if (!curFood) return undefined;
    if ('id' in curFood && curFood.id) return curFood.id;
    // Database foods are saved to your library the first time you use them. Snapshots are not.
    if (curFood.source === 'custom' && !curFood.sourceKey) return initialItem?.refId;
    const id = await saveFood(curFood);
    return id;
  }

  function buildItem(refId: number | undefined): Item {
    return {
      kind: meal ? 'meal' : 'food',
      refId,
      name,
      brand,
      servingLabel: option.label,
      per: option.per,
      qty: amount,
    };
  }

  async function submit() {
    if (!option || !(amount > 0)) return;
    setBusy(true);
    try {
      const refId = await ensureFoodId();
      const item = buildItem(refId);
      if (target.kind === 'log') {
        await logItem(baseDate, mealIdx, item, planned);
        nav.toast(`${planned ? 'Planned for' : 'Added to'} ${mealNames[mealIdx] ?? 'diary'}${baseDate !== todayStr() ? ` · ${fmtDayLabel(baseDate)}` : ''}`);
        nav.pop(target.popCount ?? 1);
      } else if (target.kind === 'entry') {
        await updateEntry(target.entry.id!, { ...item, meal: mealIdx, planned });
        nav.pop();
      } else {
        target.onPick(item);
        nav.pop(target.popCount);
      }
    } finally {
      setBusy(false);
    }
  }

  const right = savedFoodId ? (
    <button className="icon-btn" aria-label="Favorite" onClick={() => toggleFavoriteFood(savedFoodId)}>
      <Icon name="star" filled={!!liveFood?.favorite} />
    </button>
  ) : undefined;

  const primaryLabel = target.kind === 'log' ? (planned ? 'Add to plan' : 'Add to diary') : target.kind === 'entry' ? 'Save' : target.initial ? 'Update ingredient' : 'Add ingredient';

  return (
    <Screen
      back
      title={meal ? 'Meal' : 'Food'}
      right={right}
      footer={
        <>
          {target.kind === 'entry' && (
            <button
              className="btn danger sm"
              onClick={async () => {
                await deleteEntries([target.entry.id!]);
                nav.toast('Entry deleted');
                nav.pop();
              }}
            >
              Delete
            </button>
          )}
          {target.kind === 'pick' && target.onRemove && (
            <button
              className="btn danger sm"
              onClick={() => {
                target.onRemove!();
                nav.pop();
              }}
            >
              Remove
            </button>
          )}
          <button className="btn" disabled={busy || !(amount > 0) || !option} onClick={submit}>
            {primaryLabel}
          </button>
        </>
      }
    >
      <div style={{ padding: '4px 4px 14px' }}>
        <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.2 }}>{name}</div>
        <div className="ink-2 small" style={{ marginTop: 3 }}>
          {[brand, curFood?.source === 'usda' ? 'USDA FoodData Central' : curFood?.source === 'off' ? 'Open Food Facts' : meal ? `Saved meal · makes ${meal.servings} serving${meal.servings === 1 ? '' : 's'}` : null]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>

      <div className="list">
        {options.length > 1 ? (
          <SelectField
            label="Serving"
            value={option?.label ?? ''}
            options={options.map((o) => ({ value: o.label, label: o.label }))}
            onChange={(v) => {
              touched.current = true;
              setLabel(v);
            }}
          />
        ) : (
          <div className="field">
            <span className="label">Serving</span>
            <span className="ink-2">{option?.label}</span>
          </div>
        )}
        <label className="field">
          <span className="label">Amount</span>
          <NumInput
            value={qty}
            onChange={(v) => {
              touched.current = true;
              setQty(v);
            }}
            ariaLabel="Amount"
          />
          <span className="unit" style={{ maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {option && option.label.length <= 6 && !/^\d/.test(option.label) ? option.label : '×'}
          </span>
        </label>
        {target.kind !== 'pick' && (
          <SelectField label="Meal" value={mealIdx} options={mealNames.map((m, i) => ({ value: i, label: m }))} onChange={setMealIdx} />
        )}
      </div>
      {portions === 'loading' && <p className="hint">Loading servings like “1 cup” or “1 piece” from USDA…</p>}
      {portions === 'error' && (
        <div className="banner warn">
          <div style={{ flex: 1 }}>
            Only weights are shown: servings like “1 cup” or “1 piece” didn't load. {portionsError}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <button className="btn sm ghost" onClick={() => setPortionsTry((n) => n + 1)}>
              Retry
            </button>
            {/Settings/.test(portionsError) && (
              <button className="btn sm ghost" onClick={() => nav.push(<SettingsScreen />)}>
                Settings
              </button>
            )}
          </div>
        </div>
      )}
      {target.kind !== 'pick' && (
        <Segmented
          options={[
            { value: 'eaten', label: 'Eaten' },
            { value: 'planned', label: 'Planned' },
          ]}
          value={planned ? 'planned' : 'eaten'}
          onChange={(v) => setPlanned(v === 'planned')}
        />
      )}

      <div className="card">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span className="big-num">{fmtKcal(total.kcal)}</span>
          <span className="ink-2">calories</span>
          <span className="spacer" />
          <span className="muted small">{option ? fmtServing(amount, option.label) : ''}</span>
        </div>
        <SplitBar n={total} />
        <ExtraNutrients n={total} />
      </div>

      {after && (
        <div className="card small">
          <div className="ink-2" style={{ marginBottom: 6 }}>
            {fmtDayLabel(baseDate)} after this
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }} className="num">
            <span className={after.kcal < 0 ? 'over' : ''}>
              <b>{fmtKcal(Math.abs(after.kcal))}</b> cal {after.kcal < 0 ? 'over' : 'left'}
            </span>
            {(['protein', 'carbs', 'fat'] as const).map((k) => (
              <span key={k} className={after[k] < 0 ? 'over' : 'ink-2'}>
                {k[0].toUpperCase()} {fmtG(Math.abs(after[k]))}g {after[k] < 0 ? 'over' : 'left'}
              </span>
            ))}
          </div>
        </div>
      )}

      {meal && (
        <>
          <div className="section-label">
            Ingredients (whole recipe)
            <button className="link" onClick={() => nav.push(<MealEditorScreen meal={meal} />)}>
              Edit meal
            </button>
          </div>
          <div className="list">
            {meal.items.map((it, i) => (
              <div className="row" key={i}>
                <div className="row-main">
                  <div className="row-title">{it.name}</div>
                  <div className="row-sub">{fmtServing(it.qty, it.servingLabel)}</div>
                </div>
                <div className="row-value">{fmtKcal(itemTotal(it).kcal)}</div>
              </div>
            ))}
          </div>
          {meal.notes && (
            <>
              <div className="section-label">Notes</div>
              <div className="card small ink-2" style={{ lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                {meal.notes}
              </div>
            </>
          )}
        </>
      )}

      {savedFoodId && liveFood && (
        <button className="btn secondary block" style={{ marginTop: 4 }} onClick={() => nav.push(<FoodEditorScreen food={liveFood} />)}>
          <Icon name="edit" size={18} /> Edit food
        </button>
      )}
    </Screen>
  );
}

export function ExtraNutrients({ n, fiberGoal }: { n: Nutrients; fiberGoal?: number }) {
  const keys = (['fiber', 'sugar', 'satFat', 'sodium'] as const).filter((k) => n[k] != null || (k === 'fiber' && fiberGoal));
  if (!keys.length) return null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 16px', marginTop: 12, fontSize: 14 }}>
      {keys.map((k) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span className="ink-2">{NUTRIENT_META[k].label}</span>
          <span className="num">
            {k === 'sodium' ? Math.round(n[k] ?? 0) : fmtG(n[k] ?? 0)}
            {k === 'fiber' && fiberGoal ? ` / ${fiberGoal}` : ''} {NUTRIENT_META[k].unit}
          </span>
        </div>
      ))}
    </div>
  );
}
