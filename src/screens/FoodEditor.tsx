import { useState } from 'react';
import { db } from '../db';
import { deleteFood, saveFood } from '../data';
import { useNav } from '../nav';
import { kcalFromMacros, round, type Nutrients, type Serving } from '../lib/nutrition';
import type { Food } from '../types';
import { Icon, NumField, NumInput, Screen, TextField } from '../ui';

interface ExtraRow {
  label: string;
  amount: number | null;
}

/** Create or edit a food from its nutrition label. */
export function FoodEditorScreen({
  food,
  barcode,
  initialName,
  onSaved,
}: {
  food?: Food;
  barcode?: string;
  initialName?: string;
  onSaved?: (f: Food) => void;
}) {
  const nav = useNav();
  const n = food?.nutrients;
  const [name, setName] = useState(food?.name ?? initialName ?? '');
  const [brand, setBrand] = useState(food?.brand ?? '');
  const [code, setCode] = useState(food?.barcode ?? barcode ?? '');
  const [label, setLabel] = useState(food?.baseLabel ?? 'serving');
  const [grams, setGrams] = useState<number | null>(food?.baseGrams ?? null);
  const [kcal, setKcal] = useState<number | null>(n ? round(n.kcal, 1) : null);
  const [protein, setProtein] = useState<number | null>(n?.protein ?? null);
  const [carbs, setCarbs] = useState<number | null>(n?.carbs ?? null);
  const [fat, setFat] = useState<number | null>(n?.fat ?? null);
  const [fiber, setFiber] = useState<number | null>(n?.fiber ?? null);
  const [sugar, setSugar] = useState<number | null>(n?.sugar ?? null);
  const [satFat, setSatFat] = useState<number | null>(n?.satFat ?? null);
  const [sodium, setSodium] = useState<number | null>(n?.sodium ?? null);
  const [extras, setExtras] = useState<ExtraRow[]>(
    (food?.extraServings ?? []).map((s) => ({ label: s.label, amount: food?.baseGrams ? round(s.mult * food.baseGrams, 1) : round(s.mult, 3) })),
  );
  const [showMore, setShowMore] = useState(fiber != null || sugar != null || satFat != null || sodium != null);

  const fromMacros = kcalFromMacros(protein ?? 0, carbs ?? 0, fat ?? 0);
  const cleanLabel = label.trim().replace(/^1\s+/, '');
  const valid = name.trim() && cleanLabel && (kcal != null || fromMacros > 0);

  async function save() {
    if (!valid) return;
    const nutrients: Nutrients = {
      kcal: kcal ?? round(fromMacros),
      protein: protein ?? 0,
      carbs: carbs ?? 0,
      fat: fat ?? 0,
    };
    if (fiber != null) nutrients.fiber = fiber;
    if (sugar != null) nutrients.sugar = sugar;
    if (satFat != null) nutrients.satFat = satFat;
    if (sodium != null) nutrients.sodium = sodium;
    const baseGrams = grams && grams > 0 ? grams : undefined;
    const extraServings: Serving[] = extras
      .filter((e) => e.label.trim() && e.amount && e.amount > 0)
      .map((e) => ({ label: e.label.trim(), mult: baseGrams ? e.amount! / baseGrams : e.amount! }));
    const id = await saveFood({
      ...(food ?? {}),
      id: food?.id,
      name: name.trim(),
      brand: brand.trim() || undefined,
      barcode: code.replace(/\D/g, '') || undefined,
      source: food?.source ?? 'custom',
      baseLabel: cleanLabel,
      baseGrams,
      nutrients,
      extraServings,
    });
    const saved = (await db.foods.get(id))!;
    nav.toast(food ? 'Food updated' : 'Food saved');
    if (onSaved) onSaved(saved);
    else nav.pop();
  }

  return (
    <Screen
      back="Cancel"
      title={food ? 'Edit food' : 'New food'}
      footer={
        <>
          {food?.id && (
            <button
              className="btn danger sm"
              onClick={async () => {
                if (!confirm(`Delete “${food.name}”? Diary entries that used it are kept.`)) return;
                await deleteFood(food.id!);
                nav.toast('Food deleted');
                nav.pop(2);
              }}
            >
              Delete
            </button>
          )}
          <button className="btn" disabled={!valid} onClick={save}>
            Save food
          </button>
        </>
      }
    >
      {food && food.source !== 'custom' && (
        <div className="banner">From {food.source === 'usda' ? 'USDA FoodData Central' : 'Open Food Facts'}. Changes only affect your saved copy.</div>
      )}
      <div className="list">
        <TextField label="Name" value={name} onChange={setName} placeholder="e.g. Protein bar" autoFocus={!food && !initialName} />
        <TextField label="Brand" value={brand} onChange={setBrand} placeholder="Optional" />
        <label className="field">
          <span className="label" style={{ flex: 'none', minWidth: 90 }}>
            Barcode
          </span>
          <input className="wide" inputMode="numeric" value={code} placeholder="Optional" onChange={(e) => setCode(e.target.value)} />
        </label>
      </div>

      <div className="section-label">Serving size</div>
      <div className="list">
        <TextField label="Serving" value={label} onChange={setLabel} placeholder="e.g. bar, cup, slice, 100 g" />
        <NumField label="Weight (optional)" value={grams} onChange={setGrams} unit="g" decimals={1} />
      </div>
      <p className="hint">Enter the nutrition for one serving, straight from the label. Adding the weight lets you log this food in grams or ounces too.</p>

      <div className="section-label">Nutrition per {cleanLabel || 'serving'}</div>
      <div className="list">
        <NumField label="Calories" value={kcal} onChange={setKcal} placeholder={fromMacros > 0 ? String(round(fromMacros)) : '0'} decimals={1} />
        <NumField label="Protein" value={protein} onChange={setProtein} unit="g" decimals={1} />
        <NumField label="Carbohydrates" value={carbs} onChange={setCarbs} unit="g" decimals={1} />
        <NumField label="Fat" value={fat} onChange={setFat} unit="g" decimals={1} />
        {showMore ? (
          <>
            <NumField label="Fiber" value={fiber} onChange={setFiber} unit="g" decimals={1} placeholder="–" />
            <NumField label="Sugar" value={sugar} onChange={setSugar} unit="g" decimals={1} placeholder="–" />
            <NumField label="Saturated fat" value={satFat} onChange={setSatFat} unit="g" decimals={1} placeholder="–" />
            <NumField label="Sodium" value={sodium} onChange={setSodium} unit="mg" decimals={0} placeholder="–" />
          </>
        ) : (
          <button className="row add-row" onClick={() => setShowMore(true)}>
            <Icon name="plus" size={18} /> Fiber, sugar, saturated fat, sodium
          </button>
        )}
      </div>
      {kcal != null && fromMacros > 0 && Math.abs(kcal - fromMacros) > Math.max(25, kcal * 0.15) && (
        <p className="hint">Heads up: the macros add up to about {Math.round(fromMacros)} calories. Double-check the label.</p>
      )}

      <div className="section-label">Other units</div>
      <div className="list">
        {extras.map((e, i) => (
          <div className="field" key={i}>
            <input
              className="wide"
              style={{ flex: 1 }}
              value={e.label}
              placeholder="e.g. cup"
              onChange={(ev) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, label: ev.target.value } : x)))}
            />
            <span className="muted">=</span>
            <NumInput
              value={e.amount}
              onChange={(v) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, amount: v } : x)))}
              className="extra-amt"
              ariaLabel="Amount"
            />
            <span className="unit">{grams ? 'g' : `× ${cleanLabel || 'serving'}`}</span>
            <button className="icon-btn" style={{ color: 'var(--muted)' }} aria-label="Remove unit" onClick={() => setExtras((xs) => xs.filter((_, j) => j !== i))}>
              <Icon name="close" size={16} />
            </button>
          </div>
        ))}
        <button className="row add-row" onClick={() => setExtras((xs) => [...xs, { label: '', amount: null }])}>
          <Icon name="plus" size={18} /> Add a unit
        </button>
      </div>
      <p className="hint">{grams ? 'Give each unit its weight in grams.' : `Give each unit as a multiple of one ${cleanLabel || 'serving'} (e.g. a half portion = 0.5).`}</p>
    </Screen>
  );
}
