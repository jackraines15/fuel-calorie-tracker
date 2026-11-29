import { useEffect, useState } from 'react';
import { db } from '../db';
import { saveDayType, setWeight, updateSettings } from '../data';
import { useAdaptiveTdee, useDayTypes, useLatestWeight, useSettings, useTarget } from '../hooks';
import { useNav } from '../nav';
import { todayStr } from '../lib/dates';
import { fmtKcal } from '../lib/nutrition';
import {
  ACTIVITY,
  ageFromBirthYear,
  bmr,
  goalCalories,
  gramsFromBodyweight,
  gramsFromPercents,
  MACRO_PRESETS,
  tdee,
  type Activity,
  type GoalKind,
  type Sex,
} from '../lib/tdee';
import { cmToFtIn, ftInToCm, fromDisplayWeight, KG_PER_LB, toDisplayWeight, weightUnit } from '../lib/units';
import { Icon, NumField, NumInput, Row, Screen, Segmented, SelectField, SplitBar } from '../ui';

const LOSE_LB = [0.5, 1, 1.5, 2];
const GAIN_LB = [0.25, 0.5, 1];
const LOSE_KG = [0.25, 0.5, 0.75, 1];
const GAIN_KG = [0.1, 0.25, 0.5];
const PROTEIN_PER_KG = [1.6, 1.8, 2.2, 2.6];
const FAT_PCT = [20, 25, 30, 35];

/** Work out calorie burn and macro targets, then save them to a day type. */
export function CalculatorScreen() {
  const nav = useNav();
  const settings = useSettings();
  const dayTypes = useDayTypes();
  const todayTarget = useTarget(todayStr());
  const latest = useLatestWeight();
  const adaptive = useAdaptiveTdee();
  const units = settings?.units ?? 'imperial';
  const imperial = units === 'imperial';
  const p = settings?.profile;

  const [sex, setSex] = useState<Sex>(p?.sex ?? 'male');
  const [age, setAge] = useState<number | null>(p ? ageFromBirthYear(p.birthYear) : null);
  const [heightCm, setHeightCm] = useState<number | null>(p?.heightCm ?? null);
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const [activity, setActivity] = useState<Activity>(p?.activity ?? 'moderate');
  const [goal, setGoal] = useState<GoalKind>(p?.goal ?? 'lose');
  const [rateKg, setRateKg] = useState<number>(p ? Math.abs(p.ratePerWeekKg) : imperial ? KG_PER_LB : 0.5);
  const [basis, setBasis] = useState<'formula' | 'logs'>('formula');
  const [method, setMethod] = useState<'protein' | 'split'>('protein');
  const [proteinPerKg, setProteinPerKg] = useState(1.8);
  const [fatPct, setFatPct] = useState(25);
  const [presetId, setPresetId] = useState('balanced');
  const [applyTo, setApplyTo] = useState<number | null>(null);
  const [logWeight, setLogWeight] = useState(true);

  useEffect(() => {
    if (weightKg == null && latest) setWeightKg(latest.kg);
  }, [latest, weightKg]);
  useEffect(() => {
    if (applyTo == null && todayTarget?.id) setApplyTo(todayTarget.id);
  }, [todayTarget, applyTo]);

  const ft = heightCm ? cmToFtIn(heightCm) : null;
  const ready = age && age > 12 && heightCm && heightCm > 90 && weightKg && weightKg > 25;
  const rmr = ready ? bmr(sex, weightKg!, heightCm!, age!) : 0;
  const formulaTdee = ready ? tdee(sex, weightKg!, heightCm!, age!, activity) : 0;
  const baseTdee = basis === 'logs' && adaptive ? adaptive.tdee : formulaTdee;
  const signedRate = goal === 'lose' ? -rateKg : goal === 'gain' ? rateKg : 0;
  const target = ready ? goalCalories(baseTdee, signedRate, sex) : 0;
  const preset = MACRO_PRESETS.find((x) => x.id === presetId)!;
  const grams = ready
    ? method === 'protein'
      ? gramsFromBodyweight(target, weightKg!, proteinPerKg, fatPct)
      : gramsFromPercents(target, preset.protein, preset.carbs, preset.fat)
    : { protein: 0, carbs: 0, fat: 0 };
  const daily = Math.round(target - baseTdee);

  const rateOptions = goal === 'lose' ? (imperial ? LOSE_LB : LOSE_KG) : imperial ? GAIN_LB : GAIN_KG;
  const toKg = (v: number) => (imperial ? v * KG_PER_LB : v);

  async function apply() {
    if (!ready || applyTo == null) return;
    const dt = dayTypes?.find((d) => d.id === applyTo);
    if (!dt) return;
    await saveDayType({ ...dt, kcal: target, protein: grams.protein, carbs: grams.carbs, fat: grams.fat, mode: method === 'split' ? 'percent' : 'grams' });
    await updateSettings({
      profile: { sex, birthYear: new Date().getFullYear() - age!, heightCm: heightCm!, activity, goal, ratePerWeekKg: signedRate },
    });
    const todays = await db.weights.get(todayStr());
    if (logWeight && (!todays || Math.abs(todays.kg - weightKg!) > 0.01)) await setWeight(todayStr(), weightKg!);
    nav.toast(`${dt.name} target set to ${fmtKcal(target)} cal`);
    nav.pop();
  }

  return (
    <Screen
      back
      title="Goal calculator"
      footer={
        <button className="btn" disabled={!ready || applyTo == null} onClick={apply}>
          Save targets
        </button>
      }
    >
      <div className="section-label">About you</div>
      <Segmented
        options={[
          { value: 'male', label: 'Male' },
          { value: 'female', label: 'Female' },
        ]}
        value={sex}
        onChange={setSex}
      />
      <div className="list">
        <NumField label="Age" value={age} onChange={setAge} unit="yrs" decimals={0} placeholder="–" />
        {imperial ? (
          <label className="field">
            <span className="label">Height</span>
            <NumInput value={ft?.ft ?? null} onChange={(v) => setHeightCm(ftInToCm(v ?? 0, ft?.inch ?? 0))} decimals={0} placeholder="–" className="extra-amt" ariaLabel="Feet" />
            <span className="unit">ft</span>
            <NumInput value={ft?.inch ?? null} onChange={(v) => setHeightCm(ftInToCm(ft?.ft ?? 0, v ?? 0))} decimals={0} placeholder="–" className="extra-amt" ariaLabel="Inches" />
            <span className="unit">in</span>
          </label>
        ) : (
          <NumField label="Height" value={heightCm} onChange={setHeightCm} unit="cm" decimals={0} placeholder="–" />
        )}
        <NumField
          label="Current weight"
          value={weightKg != null ? Number(toDisplayWeight(weightKg, units).toFixed(1)) : null}
          onChange={(v) => setWeightKg(v != null ? fromDisplayWeight(v, units) : null)}
          unit={weightUnit(units)}
          decimals={1}
          placeholder="–"
        />
      </div>

      <div className="section-label">Activity</div>
      <div className="list">
        {(Object.keys(ACTIVITY) as Activity[]).map((a) => (
          <Row
            key={a}
            title={ACTIVITY[a].label}
            sub={ACTIVITY[a].detail}
            onClick={() => setActivity(a)}
            right={activity === a ? <span style={{ color: 'var(--accent)' }}><Icon name="check" /></span> : <span style={{ width: 22 }} />}
          />
        ))}
      </div>

      <div className="section-label">Goal</div>
      <Segmented
        options={[
          { value: 'lose', label: 'Lose' },
          { value: 'maintain', label: 'Maintain' },
          { value: 'gain', label: 'Gain' },
        ]}
        value={goal}
        onChange={(g) => {
          setGoal(g);
          if (g === 'gain' && rateKg > 0.5) setRateKg(toKg(imperial ? 0.5 : 0.25));
        }}
      />
      {goal !== 'maintain' && (
        <div className="chips" style={{ marginBottom: 6 }}>
          {rateOptions.map((r) => (
            <button key={r} className={`chip ${Math.abs(toKg(r) - rateKg) < 0.001 ? 'on' : ''}`} onClick={() => setRateKg(toKg(r))}>
              {r} {weightUnit(units)}/week
            </button>
          ))}
        </div>
      )}

      {ready ? (
        <>
          <div className="section-label">Your numbers</div>
          {adaptive && (
            <Segmented
              options={[
                { value: 'formula', label: `Formula · ${fmtKcal(formulaTdee)}` },
                { value: 'logs', label: `From my logs · ${fmtKcal(adaptive.tdee)}` },
              ]}
              value={basis}
              onChange={setBasis}
            />
          )}
          <div className="card">
            <div className="stat-grid" style={{ marginBottom: 6 }}>
              <div className="stat">
                <div className="label">Resting burn</div>
                <div className="value">{fmtKcal(rmr)}</div>
              </div>
              <div className="stat">
                <div className="label">Daily burn</div>
                <div className="value">{fmtKcal(baseTdee)}</div>
              </div>
              <div className="stat">
                <div className="label">{daily < 0 ? 'Deficit' : daily > 0 ? 'Surplus' : 'Balance'}</div>
                <div className="value">
                  {daily > 0 ? '+' : daily < 0 ? '−' : ''}
                  {fmtKcal(Math.abs(daily))}
                </div>
              </div>
            </div>
            <div className="ink-2 small" style={{ lineHeight: 1.45 }}>
              Resting burn uses the Mifflin–St Jeor equation; daily burn adds your activity level.
              {target > Math.round((baseTdee + (signedRate * 7700) / 7) / 10) * 10 && ' Your target was raised to a safe minimum.'}
            </div>
          </div>

          <div className="section-label">Macros</div>
          <Segmented
            options={[
              { value: 'protein', label: 'Protein first' },
              { value: 'split', label: '% split' },
            ]}
            value={method}
            onChange={setMethod}
          />
          {method === 'protein' ? (
            <>
              <div className="small ink-2" style={{ margin: '0 4px 6px' }}>
                Protein per {imperial ? 'lb' : 'kg'} of body weight
              </div>
              <div className="chips" style={{ marginBottom: 12 }}>
                {PROTEIN_PER_KG.map((v) => (
                  <button key={v} className={`chip ${proteinPerKg === v ? 'on' : ''}`} onClick={() => setProteinPerKg(v)}>
                    {imperial ? (v * KG_PER_LB).toFixed(1) : v} g
                  </button>
                ))}
              </div>
              <div className="small ink-2" style={{ margin: '0 4px 6px' }}>
                Fat as % of calories (carbs fill the rest)
              </div>
              <div className="chips" style={{ marginBottom: 6 }}>
                {FAT_PCT.map((v) => (
                  <button key={v} className={`chip ${fatPct === v ? 'on' : ''}`} onClick={() => setFatPct(v)}>
                    {v}%
                  </button>
                ))}
              </div>
              <p className="hint" style={{ marginTop: 8 }}>
                {imperial ? '0.7–1 g per lb' : '1.6–2.2 g per kg'} suits most people who lift or want to keep muscle while losing fat. If you have a lot of weight to lose, pick a lower
                number.
              </p>
            </>
          ) : (
            <div className="chips" style={{ marginBottom: 12 }}>
              {MACRO_PRESETS.map((x) => (
                <button key={x.id} className={`chip ${presetId === x.id ? 'on' : ''}`} onClick={() => setPresetId(x.id)}>
                  {x.label} <span style={{ opacity: 0.7 }}>{x.detail}</span>
                </button>
              ))}
            </div>
          )}

          <div className="card">
            <div className="ink-2 small">Daily target</div>
            <div className="big-num">
              {fmtKcal(target)} <span className="ink-2" style={{ fontSize: 15, fontWeight: 500 }}>cal</span>
            </div>
            <SplitBar n={{ kcal: target, ...grams }} />
          </div>

          {dayTypes && dayTypes.length > 0 && (
            <div className="list">
              <SelectField label="Save to" value={applyTo ?? dayTypes[0].id!} options={dayTypes.map((d) => ({ value: d.id!, label: d.name }))} onChange={setApplyTo} />
              <label className="field">
                <span className="label">Also log today's weight</span>
                <input type="checkbox" checked={logWeight} onChange={(e) => setLogWeight(e.target.checked)} style={{ width: 22, height: 22 }} />
              </label>
            </div>
          )}
        </>
      ) : (
        <div className="empty">Fill in your age, height and weight to see your numbers.</div>
      )}
    </Screen>
  );
}
