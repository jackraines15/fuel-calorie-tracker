import { useState } from 'react';
import { deleteEntries, logItem, updateEntry } from '../data';
import { useSettings } from '../hooks';
import { useNav } from '../nav';
import { quickItem } from '../lib/foods';
import { kcalFromMacros, round, type Item, type Nutrients } from '../lib/nutrition';
import { todayStr } from '../lib/dates';
import type { LogEntry } from '../types';
import { NumField, Screen, Segmented, SelectField, TextField } from '../ui';

/** Log calories/macros without a food — eating out, estimates, a bite of something. */
export function QuickAddScreen({
  entry,
  date,
  meal,
  onPick,
  popCount = 1,
}: {
  entry?: LogEntry;
  date?: string;
  meal?: number;
  /** Ingredient mode: hand the item back instead of logging it. */
  onPick?: (item: Item) => void;
  popCount?: number;
}) {
  const nav = useNav();
  const settings = useSettings();
  const d = entry?.date ?? date ?? todayStr();
  const [name, setName] = useState(entry?.name === 'Quick add' ? '' : (entry?.name ?? ''));
  const [kcal, setKcal] = useState<number | null>(entry ? round(entry.per.kcal * entry.qty) : null);
  const [protein, setProtein] = useState<number | null>(entry ? round(entry.per.protein * entry.qty, 1) : null);
  const [carbs, setCarbs] = useState<number | null>(entry ? round(entry.per.carbs * entry.qty, 1) : null);
  const [fat, setFat] = useState<number | null>(entry ? round(entry.per.fat * entry.qty, 1) : null);
  const [mealIdx, setMealIdx] = useState(entry?.meal ?? meal ?? 0);
  const [planned, setPlanned] = useState(entry ? !!entry.planned : d > todayStr());

  const fromMacros = kcalFromMacros(protein ?? 0, carbs ?? 0, fat ?? 0);
  const finalKcal = kcal ?? (fromMacros > 0 ? round(fromMacros) : null);
  const valid = finalKcal != null && finalKcal >= 0 && (finalKcal > 0 || fromMacros > 0);

  async function save() {
    if (!valid) return;
    const n: Nutrients = { kcal: finalKcal!, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0 };
    const item = quickItem(name, n);
    if (onPick) {
      onPick(item);
      nav.pop(popCount);
      return;
    }
    if (entry?.id) {
      await updateEntry(entry.id, { ...item, meal: mealIdx, planned });
      nav.pop();
    } else {
      await logItem(d, mealIdx, item, planned);
      nav.toast(`Added to ${settings?.mealNames[mealIdx] ?? 'diary'}`);
      nav.pop(popCount);
    }
  }

  return (
    <Screen
      back
      title={entry ? 'Edit quick add' : 'Quick add'}
      footer={
        <>
          {entry?.id && (
            <button
              className="btn danger sm"
              onClick={async () => {
                await deleteEntries([entry.id!]);
                nav.pop();
              }}
            >
              Delete
            </button>
          )}
          <button className="btn" disabled={!valid} onClick={save}>
            {entry ? 'Save' : onPick ? 'Add ingredient' : 'Add'}
          </button>
        </>
      }
    >
      <div className="list">
        <TextField value={name} onChange={setName} placeholder="Description (optional)" />
      </div>
      <div className="list">
        <NumField label="Calories" value={kcal} onChange={setKcal} placeholder={fromMacros > 0 ? String(round(fromMacros)) : '0'} decimals={0} />
        <NumField label="Protein" value={protein} onChange={setProtein} unit="g" decimals={1} />
        <NumField label="Carbs" value={carbs} onChange={setCarbs} unit="g" decimals={1} />
        <NumField label="Fat" value={fat} onChange={setFat} unit="g" decimals={1} />
      </div>
      <p className="hint">Leave calories empty to calculate them from the macros (4 / 4 / 9 per gram).</p>
      {!onPick && settings && (
        <>
          <div className="list">
            <SelectField label="Meal" value={mealIdx} options={settings.mealNames.map((m, i) => ({ value: i, label: m }))} onChange={setMealIdx} />
          </div>
          <Segmented
            options={[
              { value: 'eaten', label: 'Eaten' },
              { value: 'planned', label: 'Planned' },
            ]}
            value={planned ? 'planned' : 'eaten'}
            onChange={(v) => setPlanned(v === 'planned')}
          />
        </>
      )}
    </Screen>
  );
}
