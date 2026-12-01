import { useState } from 'react';
import { deleteMeal, saveMeal } from '../data';
import { useSettings } from '../hooks';
import { useNav } from '../nav';
import { fmtG, fmtKcal, fmtServing, itemTotal, scale, sumItems, type Item } from '../lib/nutrition';
import { mealIndexForNow, todayStr } from '../lib/dates';
import type { Meal } from '../types';
import { Empty, Icon, NumField, Row, Screen, SelectField, SplitBar, TextField } from '../ui';
import { MEAL_TAGS } from '../lib/starter';
import { AddFoodScreen } from './AddFood';
import { FoodDetailScreen, subjectForItem } from './FoodDetail';

/** Build a meal or recipe from ingredients. A recipe that makes 4 servings is logged a serving at a time. */
export function MealEditorScreen({ meal, initialItems, initialName }: { meal?: Meal; initialItems?: Item[]; initialName?: string }) {
  const nav = useNav();
  const settings = useSettings();
  const [name, setName] = useState(meal?.name ?? initialName ?? '');
  const [servings, setServings] = useState<number | null>(meal?.servings ?? 1);
  const [items, setItems] = useState<Item[]>(meal?.items ?? initialItems ?? []);
  const [notes, setNotes] = useState(meal?.notes ?? '');
  const [tag, setTag] = useState(meal?.tag ?? '');

  const total = sumItems(items);
  const n = servings && servings > 0 ? servings : 1;
  const per = scale(total, 1 / n);
  const valid = name.trim() && items.length > 0 && servings && servings > 0;

  function addIngredient() {
    nav.push(<AddFoodScreen onPick={(item) => setItems((xs) => [...xs, item])} excludeMealId={meal?.id} />);
  }

  async function editIngredient(i: number) {
    const item = items[i];
    const subject = await subjectForItem(item);
    nav.push(
      <FoodDetailScreen
        subject={subject}
        target={{
          kind: 'pick',
          initial: item,
          popCount: 1,
          onPick: (it) => setItems((xs) => xs.map((x, j) => (j === i ? { ...it, kind: item.kind === 'quick' ? 'quick' : it.kind } : x))),
          onRemove: () => setItems((xs) => xs.filter((_, j) => j !== i)),
        }}
      />,
    );
  }

  async function save(): Promise<number | undefined> {
    if (!valid) return;
    const id = await saveMeal({ ...(meal ?? {}), id: meal?.id, name: name.trim(), servings: servings!, items, notes: notes.trim() || undefined, tag: tag || undefined });
    nav.toast(meal ? 'Meal updated' : 'Meal saved');
    return id;
  }

  return (
    <Screen
      back="Cancel"
      title={meal ? 'Edit meal' : 'New meal'}
      footer={
        <>
          {meal?.id && (
            <button
              className="btn danger sm"
              onClick={async () => {
                if (!confirm(`Delete “${meal.name}”? Diary entries that used it are kept.`)) return;
                await deleteMeal(meal.id!);
                nav.toast('Meal deleted');
                nav.popAll();
              }}
            >
              Delete
            </button>
          )}
          <button
            className="btn"
            disabled={!valid}
            onClick={async () => {
              if (await save()) nav.pop();
            }}
          >
            Save meal
          </button>
        </>
      }
    >
      <div className="list">
        <TextField label="Name" value={name} onChange={setName} placeholder="e.g. Chicken burrito bowl" autoFocus={!meal && !initialName} />
        <NumField label="Makes" value={servings} onChange={setServings} unit={servings === 1 ? 'serving' : 'servings'} decimals={2} />
        <SelectField
          label="Meal type"
          value={tag}
          options={[{ value: '', label: 'Any' }, ...MEAL_TAGS.map((t) => ({ value: t, label: t }))]}
          onChange={setTag}
        />
      </div>
      <p className="hint">For a batch recipe, enter how many portions it makes. Each time you log it you pick how many portions you ate.</p>

      <div className="section-label">Ingredients</div>
      <div className="list">
        {items.length === 0 && <Empty>No ingredients yet.</Empty>}
        {items.map((it, i) => (
          <Row
            key={i}
            title={it.name}
            sub={[it.brand, fmtServing(it.qty, it.servingLabel)].filter(Boolean).join(' · ')}
            value={`${fmtKcal(itemTotal(it).kcal)} cal`}
            onClick={() => editIngredient(i)}
            chevron
          />
        ))}
        <button className="row add-row" onClick={addIngredient}>
          <Icon name="plus" size={18} /> Add ingredient
        </button>
      </div>

      {items.length > 0 && (
        <div className="card">
          <div style={{ display: 'flex', gap: 16, marginBottom: 4 }}>
            <div style={{ flex: 1 }}>
              <div className="ink-2 small">Per serving</div>
              <div className="big-num">{fmtKcal(per.kcal)}</div>
            </div>
            {n !== 1 && (
              <div style={{ flex: 1 }}>
                <div className="ink-2 small">Whole recipe</div>
                <div style={{ fontSize: 22, fontWeight: 600, marginTop: 6 }}>{fmtKcal(total.kcal)}</div>
              </div>
            )}
          </div>
          <SplitBar n={per} />
          <div className="small ink-2" style={{ marginTop: 8 }}>
            Per serving: P {fmtG(per.protein)}g · C {fmtG(per.carbs)}g · F {fmtG(per.fat)}g
            {per.fiber != null ? ` · Fiber ${fmtG(per.fiber)}g` : ''}
          </div>
        </div>
      )}

      <div className="section-label">Notes</div>
      <div className="list">
        <label className="field">
          <textarea value={notes} placeholder="Recipe steps, prep notes…" onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>

      {meal?.id && settings && (
        <button
          className="btn ghost block"
          disabled={!valid}
          onClick={async () => {
            const id = await save();
            if (!id) return;
            const fresh = { ...meal, name: name.trim(), servings: servings!, items };
            nav.replace(
              <FoodDetailScreen
                subject={{ type: 'meal', meal: fresh }}
                target={{ kind: 'log', date: todayStr(), meal: mealIndexForNow(settings.mealNames.length), popCount: 1 }}
              />,
            );
          }}
        >
          Save & log this meal
        </button>
      )}
    </Screen>
  );
}
