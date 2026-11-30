import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { eraseAll, exportAll, importAll, removeMealSlot, updateSettings } from '../data';
import { useSettings } from '../hooks';
import { useNav } from '../nav';
import { todayStr } from '../lib/dates';
import { cleanApiKey, testUsdaKey, USDA_SIGNUP_URL, type FoodApiError } from '../lib/foodApi';
import { Icon, Screen, Segmented } from '../ui';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function SettingsScreen() {
  const nav = useNav();
  const settings = useSettings();
  const lastBackup = useLiveQuery(async () => (await db.kv.get('lastBackup'))?.value as number | undefined, []);
  const counts = useLiveQuery(async () => ({ entries: await db.entries.count(), foods: await db.foods.count(), meals: await db.meals.count() }), []);
  const [key, setKey] = useState<string | null>(null);
  const [names, setNames] = useState<string[] | null>(null);
  const [test, setTest] = useState<{ state: 'idle' | 'testing' | 'ok' | 'err'; msg: string }>({ state: 'idle', msg: '' });
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);

  if (!settings) return <Screen back title="Settings">{null}</Screen>;
  const keyValue = key ?? settings.usdaKey;
  const cleanKey = cleanApiKey(keyValue);
  const mealNames = names ?? settings.mealNames;

  async function backup() {
    const json = await exportAll();
    const name = `fuel-backup-${todayStr()}.json`;
    const file = new File([json], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Fuel backup' });
      } else {
        const url = URL.createObjectURL(file);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      }
      await db.kv.put({ key: 'lastBackup', value: Date.now() });
      nav.toast('Backup created');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') nav.toast('Backup failed');
    }
  }

  async function restore(f: File) {
    const text = await f.text();
    if (!confirm('Replace everything in the app with this backup? Your current data will be overwritten.')) return;
    try {
      const r = await importAll(text);
      nav.toast(`Restored ${r.entries} entries, ${r.foods} foods, ${r.meals} meals`);
    } catch (e) {
      alert((e as Error).message || "That file couldn't be read.");
    }
  }

  const daysSinceBackup = lastBackup ? Math.floor((Date.now() - lastBackup) / 86400000) : null;

  return (
    <Screen back title="Settings">
      <div className="section-label">Units</div>
      <Segmented
        options={[
          { value: 'imperial', label: 'US (lb, ft)' },
          { value: 'metric', label: 'Metric (kg, cm)' },
        ]}
        value={settings.units}
        onChange={(units) => updateSettings({ units })}
      />

      <div className="section-label">Meals</div>
      <div className="list">
        {mealNames.map((m, i) => (
          <label className="field" key={i}>
            <input
              className="wide"
              value={m}
              onChange={(e) => {
                // Save as you type: on iPhone, tapping Back doesn't blur the field, so blur alone can lose edits.
                const next = mealNames.map((x, j) => (j === i ? e.target.value : x));
                setNames(next);
                updateSettings({ mealNames: next });
              }}
              onBlur={async () => {
                await updateSettings({ mealNames: mealNames.map((x, j) => x.trim() || `Meal ${j + 1}`) });
                setNames(null);
              }}
            />
            {mealNames.length > 1 && (
              <button
                className="icon-btn"
                style={{ color: 'var(--muted)' }}
                aria-label={`Remove ${m}`}
                onClick={async (e) => {
                  e.preventDefault();
                  if (confirm(`Remove “${m}”? Anything logged there moves to ${mealNames[i === 0 ? 1 : i - 1]}.`)) {
                    await removeMealSlot(i);
                    setNames(null);
                  }
                }}
              >
                <Icon name="close" size={16} />
              </button>
            )}
          </label>
        ))}
        {mealNames.length < 6 && (
          <button className="row add-row" onClick={() => updateSettings({ mealNames: [...settings.mealNames, `Meal ${settings.mealNames.length + 1}`] })}>
            <Icon name="plus" size={18} /> Add a meal
          </button>
        )}
      </div>

      <div className="section-label">Food database</div>
      <div className="list">
        <label className="field">
          <span className="label" style={{ flex: 'none' }}>
            USDA key
          </span>
          <input
            className="wide"
            value={keyValue}
            placeholder="Paste your free API key"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => {
              // Saved on every change (cleaned of stray spaces and line breaks), not just on blur.
              setKey(e.target.value);
              setTest({ state: 'idle', msg: '' });
              updateSettings({ usdaKey: cleanApiKey(e.target.value) });
            }}
          />
        </label>
        <div className="field">
          <span className={`label small ${test.state === 'err' ? 'over' : test.state === 'ok' ? 'delta-good' : 'ink-2'}`} style={{ lineHeight: 1.35, padding: '6px 0' }}>
            {test.state === 'testing'
              ? 'Testing…'
              : test.msg ||
                (!cleanKey
                  ? 'No key saved: using the shared demo key.'
                  : cleanKey.length !== 40
                    ? `Saved, but USDA keys are 40 characters and this is ${cleanKey.length}. Check it was pasted in full.`
                    : 'Key saved.')}
          </span>
          <button
            className="btn sm ghost"
            disabled={!cleanKey || test.state === 'testing'}
            onClick={async () => {
              setTest({ state: 'testing', msg: '' });
              try {
                const r = await testUsdaKey(cleanKey);
                setTest({ state: 'ok', msg: `✓ Key works${r.remaining != null ? ` (${r.remaining.toLocaleString()} searches left this hour)` : ''}.` });
              } catch (e) {
                const err = e as FoodApiError;
                setTest({
                  state: 'err',
                  msg: err.status === 403 ? "USDA didn't accept this key. Make sure you copied the whole key from USDA's email." : err.message,
                });
              }
            }}
          >
            Test key
          </button>
        </div>
      </div>
      <p className="hint">
        Without a key the app uses USDA's shared demo key, which only allows a few searches an hour. A personal key is free and allows 1,000 an hour.{' '}
        <a href={USDA_SIGNUP_URL} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
          Get a key
        </a>{' '}
        (sign up with your email; the key is emailed to you).
      </p>

      <div className="section-label">Your data</div>
      <div className="card small ink-2" style={{ lineHeight: 1.5 }}>
        Everything is stored only on this phone
        {counts ? `: ${plural(counts.entries, 'diary entry', 'diary entries')}, ${plural(counts.foods, 'food')}, ${plural(counts.meals, 'meal')}` : ''}. Nothing is uploaded.
        {persisted === false && ' Safari may clear data for websites you rarely open, so add the app to your Home Screen and back up now and then.'}
        {daysSinceBackup != null ? ` Last backup: ${daysSinceBackup === 0 ? 'today' : `${daysSinceBackup} day${daysSinceBackup === 1 ? '' : 's'} ago`}.` : ' No backup yet.'}
      </div>
      <div className="list">
        <button className="row" onClick={backup}>
          <div className="row-main">
            <div className="row-title" style={{ color: 'var(--accent)' }}>
              Back up to a file
            </div>
            <div className="row-sub">Save to Files, iCloud Drive or AirDrop</div>
          </div>
        </button>
        <button className="row" onClick={() => fileRef.current?.click()}>
          <div className="row-main">
            <div className="row-title" style={{ color: 'var(--accent)' }}>
              Restore from a backup
            </div>
            <div className="row-sub">Replaces what's in the app now</div>
          </div>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) restore(f);
        }}
      />
      <button
        className="btn danger block"
        onClick={async () => {
          if (!confirm('Erase all diary entries, foods, meals, targets and weigh-ins? This cannot be undone.')) return;
          if (!confirm('Really erase everything? Consider making a backup first.')) return;
          await eraseAll();
        }}
      >
        Erase all data
      </button>

      <div className="section-label">About</div>
      <div className="card small ink-2" style={{ lineHeight: 1.5 }}>
        Fuel 1.0. Food data from{' '}
        <a href="https://fdc.nal.usda.gov/" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
          USDA FoodData Central
        </a>{' '}
        and{' '}
        <a href="https://world.openfoodfacts.org/" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
          Open Food Facts
        </a>{' '}
        (available under the Open Database License). Calorie and macro estimates are a guide, not medical advice.
      </div>
    </Screen>
  );
}
