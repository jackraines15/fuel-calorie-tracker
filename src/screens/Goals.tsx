import { useState } from 'react';
import { deleteDayType, saveDayType, updateSettings } from '../data';
import { useDayTypes, useSettings, useTarget } from '../hooks';
import { useNav } from '../nav';
import { todayStr, WEEK_ORDER, WEEKDAY_LONG } from '../lib/dates';
import { fmtKcal, kcalFromMacros, macroSplit, round } from '../lib/nutrition';
import { gramsFromPercents, MACRO_PRESETS } from '../lib/tdee';
import type { DayType } from '../types';
import { Icon, MACROS, macroColor, NumField, Row, Screen, Segmented, SelectField, SplitBar, TextField } from '../ui';
import { CalculatorScreen } from './Calculator';
import { SettingsScreen } from './Settings';

export function GoalsScreen() {
  const nav = useNav();
  const settings = useSettings();
  const dayTypes = useDayTypes();
  const today = useTarget(todayStr());

  return (
    <Screen
      largeTitle="Goals"
      right={
        <button className="icon-btn" aria-label="Settings" onClick={() => nav.push(<SettingsScreen />)}>
          <Icon name="gear" />
        </button>
      }
    >
      {today && (
        <div className="card">
          <div className="ink-2 small">Today · {today.name}</div>
          <div className="big-num">
            {fmtKcal(today.kcal)} <span className="ink-2" style={{ fontSize: 15, fontWeight: 500 }}>cal</span>
          </div>
          <SplitBar n={today} />
        </div>
      )}

      <button className="btn ghost block" style={{ marginBottom: 6 }} onClick={() => nav.push(<CalculatorScreen />)}>
        <Icon name="goals" size={18} /> {settings?.profile ? 'Recalculate my targets' : 'Calculate my targets'}
      </button>
      <p className="hint" style={{ marginTop: 4 }}>
        Uses your height, weight, age and activity to estimate your daily burn, then sets calories and macros for your goal.
      </p>

      <div className="section-label">Day types</div>
      <div className="list">
        {dayTypes?.map((d) => (
          <Row
            key={d.id}
            title={d.name}
            sub={`P ${d.protein}g · C ${d.carbs}g · F ${d.fat}g`}
            value={`${fmtKcal(d.kcal)} cal`}
            chevron
            onClick={() => nav.push(<DayTypeEditor dayType={d} />)}
          />
        ))}
        <button className="row add-row" onClick={() => nav.push(<DayTypeEditor />)}>
          <Icon name="plus" size={18} /> Add a day type
        </button>
      </div>
      <p className="hint">Use more than one if your needs change day to day, e.g. a higher-carb "Training" day and a lighter "Rest" day.</p>

      {settings && dayTypes && dayTypes.length > 0 && (
        <>
          <div className="section-label">Weekly schedule</div>
          <div className="list">
            {WEEK_ORDER.map((wd) => (
              <SelectField
                key={wd}
                label={WEEKDAY_LONG[wd]}
                value={settings.schedule[wd] ?? dayTypes[0].id!}
                options={dayTypes.map((d) => ({ value: d.id!, label: d.name }))}
                onChange={(id) => {
                  const schedule = [...settings.schedule];
                  for (let i = 0; i < 7; i++) if (schedule[i] == null) schedule[i] = dayTypes[0].id!;
                  schedule[wd] = id;
                  updateSettings({ schedule });
                }}
              />
            ))}
          </div>
          <p className="hint">You can still switch a single date to a different day type from the diary.</p>
        </>
      )}
    </Screen>
  );
}

/** Edit one set of daily targets, either as calories + % split, or as grams. */
export function DayTypeEditor({ dayType }: { dayType?: DayType }) {
  const nav = useNav();
  const dayTypes = useDayTypes();
  const start = dayType ?? { name: '', kcal: 2000, protein: 150, carbs: 200, fat: 67, mode: 'percent' as const };
  const split0 = macroSplit(start);
  const [name, setName] = useState(start.name);
  const [mode, setMode] = useState<'percent' | 'grams'>(start.mode);
  const [kcal, setKcal] = useState<number | null>(start.kcal);
  const [pct, setPct] = useState({ protein: round(split0.protein), carbs: round(split0.carbs), fat: round(split0.fat) });
  const [grams, setGrams] = useState({ protein: start.protein, carbs: start.carbs, fat: start.fat });
  const [fiber, setFiber] = useState<number | null>(start.fiber ?? null);

  const pctSum = pct.protein + pct.carbs + pct.fat;
  const fromPct = gramsFromPercents(kcal ?? 0, pct.protein, pct.carbs, pct.fat);
  const g = mode === 'percent' ? fromPct : grams;
  const totalKcal = mode === 'percent' ? (kcal ?? 0) : round(kcalFromMacros(grams.protein, grams.carbs, grams.fat));
  const valid = name.trim() && totalKcal > 0 && (mode === 'grams' || Math.round(pctSum) === 100);

  function switchMode(m: 'percent' | 'grams') {
    if (m === mode) return;
    if (m === 'grams') setGrams(fromPct);
    else {
      const s = macroSplit(grams);
      setKcal(round(kcalFromMacros(grams.protein, grams.carbs, grams.fat)));
      setPct({ protein: round(s.protein), carbs: round(s.carbs), fat: 100 - round(s.protein) - round(s.carbs) });
    }
    setMode(m);
  }

  async function save() {
    if (!valid) return;
    await saveDayType({ id: dayType?.id, name: name.trim(), kcal: totalKcal, protein: g.protein, carbs: g.carbs, fat: g.fat, fiber: fiber ?? undefined, mode });
    nav.toast('Targets saved');
    nav.pop();
  }

  return (
    <Screen
      back="Cancel"
      title={dayType ? 'Edit targets' : 'New day type'}
      footer={
        <>
          {dayType?.id && (dayTypes?.length ?? 0) > 1 && (
            <button
              className="btn danger sm"
              onClick={async () => {
                if (!confirm(`Delete “${dayType.name}”? Days using it switch to another day type.`)) return;
                await deleteDayType(dayType.id!);
                nav.pop();
              }}
            >
              Delete
            </button>
          )}
          <button className="btn" disabled={!valid} onClick={save}>
            Save
          </button>
        </>
      }
    >
      <div className="list">
        <TextField label="Name" value={name} onChange={setName} placeholder="e.g. Training day" autoFocus={!dayType} />
      </div>
      <Segmented
        options={[
          { value: 'percent', label: 'Calories + % split' },
          { value: 'grams', label: 'Grams' },
        ]}
        value={mode}
        onChange={switchMode}
      />

      {mode === 'percent' ? (
        <>
          <div className="list">
            <NumField label="Calories" value={kcal} onChange={setKcal} decimals={0} />
            {MACROS.map((m) => (
              <NumField
                key={m.key}
                label={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span className="swatch" style={{ background: macroColor(m.key) }} />
                    {m.label} <span className="muted small">{fromPct[m.key]} g</span>
                  </span>
                }
                value={pct[m.key]}
                onChange={(v) => setPct((p) => ({ ...p, [m.key]: v ?? 0 }))}
                unit="%"
                decimals={0}
              />
            ))}
          </div>
          <p className={`hint ${Math.round(pctSum) !== 100 ? 'over' : ''}`}>
            {Math.round(pctSum) === 100 ? 'Split adds up to 100%.' : `Split adds up to ${Math.round(pctSum)}%. It needs to be 100%.`}
          </p>
          <div className="section-label">Presets</div>
          <div className="chips" style={{ marginBottom: 14 }}>
            {MACRO_PRESETS.map((p) => (
              <button
                key={p.id}
                className={`chip ${pct.protein === p.protein && pct.carbs === p.carbs && pct.fat === p.fat ? 'on' : ''}`}
                onClick={() => setPct({ protein: p.protein, carbs: p.carbs, fat: p.fat })}
              >
                {p.label} <span style={{ opacity: 0.7 }}>{p.detail}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="list">
            {MACROS.map((m) => (
              <NumField
                key={m.key}
                label={
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <span className="swatch" style={{ background: macroColor(m.key) }} />
                    {m.label}
                  </span>
                }
                value={grams[m.key]}
                onChange={(v) => setGrams((x) => ({ ...x, [m.key]: v ?? 0 }))}
                unit="g"
                decimals={0}
              />
            ))}
            <div className="field">
              <span className="label">Calories</span>
              <b className="num">{fmtKcal(totalKcal)}</b>
            </div>
          </div>
          <p className="hint">Calories are worked out from your macros: 4 per gram of protein and carbs, 9 per gram of fat.</p>
        </>
      )}

      <div className="card">
        <div className="ink-2 small">Daily target</div>
        <div className="big-num">{fmtKcal(totalKcal)}</div>
        <SplitBar n={{ kcal: totalKcal, ...g }} />
      </div>

      <div className="list">
        <NumField label="Fiber goal (optional)" value={fiber} onChange={setFiber} unit="g" decimals={0} placeholder="–" />
      </div>
    </Screen>
  );
}
