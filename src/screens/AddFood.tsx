import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { logItem, recentItems, type NewFood } from '../data';
import { useSettings } from '../hooks';
import { useNav } from '../nav';
import { defaultPortion, itemFromFood, itemFromMeal, matchesQuery, mealPerServing } from '../lib/foods';
import { cleanApiKey, fetchOffProduct, searchOFF, searchUSDA, type SearchHit } from '../lib/foodApi';
import { sameTag } from '../lib/starter';
import { fmtKcal, fmtServing, itemTotal, type Item } from '../lib/nutrition';
import { fmtDayLabel, todayStr } from '../lib/dates';
import type { Food, LogEntry, Meal } from '../types';
import { Empty, Icon, Row, Screen, Segmented, Spinner } from '../ui';
import { FoodDetailScreen, subjectForItem, type DetailTarget } from './FoodDetail';
import { BarcodeScreen } from './Barcode';
import { FoodEditorScreen } from './FoodEditor';
import { QuickAddScreen } from './QuickAdd';
import { SettingsScreen } from './Settings';

interface Props {
  /** Diary mode */
  date?: string;
  meal?: number;
  /** Ingredient mode: return the chosen item instead of logging it. */
  onPick?: (item: Item) => void;
  /** Don't offer this meal as an ingredient of itself. */
  excludeMealId?: number;
}

type SourceState = { loading: boolean; hits: SearchHit[]; error: string };
const idle: SourceState = { loading: false, hits: [], error: '' };

export function AddFoodScreen({ date, meal, onPick, excludeMealId }: Props) {
  const nav = useNav();
  const settings = useSettings();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'mine' | 'db'>('mine');
  const [usda, setUsda] = useState<SourceState>(idle);
  const [off, setOff] = useState<SourceState>(idle);
  const [searched, setSearched] = useState('');
  const [opening, setOpening] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const diary = !onPick;
  const day = date ?? todayStr();
  const mealIdx = meal ?? 0;
  const mealName = settings?.mealNames[mealIdx] ?? 'Diary';
  const planned = day > todayStr();
  const target: DetailTarget = onPick ? { kind: 'pick', onPick, popCount: 2 } : { kind: 'log', date: day, meal: mealIdx, popCount: 2 };

  const foods = useLiveQuery(() => db.foods.toArray(), []);
  const meals = useLiveQuery(() => db.meals.toArray(), []);
  const recent = useLiveQuery(() => recentItems(30), []);

  const q = query.trim();
  const local = useMemo(() => {
    if (!foods || !meals) return null;
    const ms = meals.filter((m) => m.id !== excludeMealId);
    if (!q) {
      // Logging to Breakfast? Meals tagged Breakfast come first.
      const forSlot = diary ? ms.filter((m) => sameTag(m.tag, mealName)) : [];
      const recentFirst = (a: Meal, b: Meal) => Number(!!b.favorite) - Number(!!a.favorite) || b.lastUsed - a.lastUsed || b.updatedAt - a.updatedAt;
      return {
        foods: foods.filter((f) => f.favorite).sort((a, b) => a.name.localeCompare(b.name)),
        slotMeals: forSlot.sort(recentFirst),
        meals: ms
          .filter((m) => !forSlot.includes(m))
          .sort((a, b) => b.lastUsed - a.lastUsed || b.updatedAt - a.updatedAt)
          .slice(0, 6),
      };
    }
    return {
      foods: foods.filter((f) => matchesQuery(`${f.name} ${f.brand ?? ''}`, q)).sort((a, b) => b.useCount - a.useCount || a.name.localeCompare(b.name)),
      slotMeals: [],
      meals: ms.filter((m) => matchesQuery(`${m.name} ${m.tag ?? ''}`, q)).sort((a, b) => b.useCount - a.useCount),
    };
  }, [foods, meals, q, excludeMealId, diary, mealName]);

  async function runSearch(text = q) {
    if (!text) return;
    setTab('db');
    setSearched(text);
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setUsda({ loading: true, hits: [], error: '' });
    setOff({ loading: true, hits: [], error: '' });
    const key = settings?.usdaKey ?? '';
    searchUSDA(text, key, ac.signal)
      .then((hits) => setUsda({ loading: false, hits, error: '' }))
      .catch((e) => e.name !== 'AbortError' && setUsda({ loading: false, hits: [], error: e.message }));
    searchOFF(text, ac.signal)
      .then((hits) => setOff({ loading: false, hits, error: '' }))
      .catch((e) => e.name !== 'AbortError' && setOff({ loading: false, hits: [], error: e.message }));
  }

  const openFood = (food: NewFood | Food) => nav.push(<FoodDetailScreen subject={{ type: 'food', food }} target={target} />);
  const openMeal = (m: Meal) => nav.push(<FoodDetailScreen subject={{ type: 'meal', meal: m }} target={target} />);

  async function openHit(hit: SearchHit) {
    if (hit.food) return openFood(hit.food);
    if (!hit.code) return;
    setOpening(hit.key);
    try {
      const food = await fetchOffProduct(hit.code);
      if (food) openFood(food);
      else nav.toast('No nutrition info for that product');
    } catch (e) {
      nav.toast((e as Error).message);
    } finally {
      setOpening('');
    }
  }

  /** One-tap log with the last-used portion. */
  async function quickLog(item: Item) {
    await logItem(day, mealIdx, item, planned);
    nav.toast(`${item.name} → ${mealName}`);
  }

  async function quickLogRecent(e: LogEntry) {
    const s = await subjectForItem(e);
    if (s.type === 'food' && 'id' in s.food && s.food.id) {
      const f = s.food as Food;
      const p = defaultPortion(f);
      return quickLog(itemFromFood(f, p.label, p.qty));
    }
    if (s.type === 'meal') return quickLog(itemFromMeal(s.meal, e.qty));
    const { id: _i, date: _d, meal: _m, planned: _p, createdAt: _c, ...item } = e;
    return quickLog(item);
  }

  const plusBtn = (onClick: () => void, label: string) =>
    diary ? (
      <button
        className="icon-btn"
        aria-label={`Quick add ${label}`}
        onClick={(ev) => {
          ev.stopPropagation();
          onClick();
        }}
        style={{ marginRight: -8 }}
      >
        <Icon name="plus" />
      </button>
    ) : undefined;

  const foodRow = (f: Food) => {
    const p = defaultPortion(f);
    const it = itemFromFood(f, p.label, p.qty);
    return (
      <Row
        key={`f${f.id}`}
        title={f.name}
        sub={[f.brand, `${fmtKcal(itemTotal(it).kcal)} cal · ${fmtServing(p.qty, p.label)}`].filter(Boolean).join(' · ')}
        onClick={() => openFood(f)}
        right={plusBtn(() => quickLog(it), f.name)}
      />
    );
  };

  const mealRow = (m: Meal) => (
    <Row
      key={`m${m.id}`}
      title={m.name}
      sub={`Meal · ${fmtKcal(mealPerServing(m).kcal)} cal per serving · ${m.items.length} item${m.items.length === 1 ? '' : 's'}`}
      onClick={() => openMeal(m)}
      right={plusBtn(() => quickLog(itemFromMeal(m, 1)), m.name)}
    />
  );

  const actions: { icon: string; label: string; onClick: () => void }[] = [
    {
      icon: 'barcode',
      label: 'Scan',
      onClick: () =>
        nav.push(
          <BarcodeScreen
            onFound={(food) => nav.replace(<FoodDetailScreen subject={{ type: 'food', food }} target={target} />)}
            onMissing={(code) =>
              nav.replace(<FoodEditorScreen barcode={code} onSaved={(f) => nav.replace(<FoodDetailScreen subject={{ type: 'food', food: f }} target={target} />)} />)
            }
          />,
        ),
    },
    {
      icon: 'bolt',
      label: 'Quick add',
      onClick: () => nav.push(<QuickAddScreen date={day} meal={mealIdx} onPick={onPick} popCount={2} />),
    },
    {
      icon: 'edit',
      label: 'New food',
      onClick: () =>
        nav.push(<FoodEditorScreen initialName={q} onSaved={(f) => nav.replace(<FoodDetailScreen subject={{ type: 'food', food: f }} target={target} />)} />),
    },
  ];

  const usingDemoKey = !cleanApiKey(settings?.usdaKey);

  return (
    <Screen back="Cancel" title={diary ? `${mealName}${day !== todayStr() ? ` · ${fmtDayLabel(day)}` : ''}` : 'Add ingredient'}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          (document.activeElement as HTMLElement)?.blur();
          runSearch();
        }}
        className="search"
        style={{ marginBottom: 12 }}
      >
        <Icon name="search" size={18} />
        <input type="search" enterKeyHint="search" placeholder="Search foods" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" autoCorrect="off" />
        {query && (
          <button type="button" className="icon-btn" style={{ minHeight: 30, padding: 4, color: 'var(--muted)' }} onClick={() => setQuery('')} aria-label="Clear">
            <Icon name="close" size={16} />
          </button>
        )}
      </form>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
        {actions.map((a) => (
          <button key={a.label} className="btn secondary" style={{ flexDirection: 'column', gap: 4, padding: '10px 4px', fontSize: 13, fontWeight: 500 }} onClick={a.onClick}>
            <span style={{ color: 'var(--accent)' }}>
              <Icon name={a.icon} />
            </span>
            {a.label}
          </button>
        ))}
      </div>

      <Segmented
        options={[
          { value: 'mine', label: 'My foods' },
          { value: 'db', label: 'Food database' },
        ]}
        value={tab}
        onChange={(t) => {
          setTab(t);
          if (t === 'db' && q && q !== searched) runSearch();
        }}
      />

      {diary && planned && tab === 'mine' && <div className="banner">Planning ahead: foods you add for {fmtDayLabel(day)} are saved as planned.</div>}

      {tab === 'mine' && local && (
        <>
          {!q && local.slotMeals.length > 0 && <Group title={`${mealName} meals`}>{local.slotMeals.map(mealRow)}</Group>}
          {!q && recent && recent.length > 0 && (
            <Group title="Recent">
              {recent.map((e) => (
                <Row
                  key={e.id}
                  title={e.name}
                  sub={[e.kind === 'meal' ? 'Meal' : e.brand, `${fmtKcal(itemTotal(e).kcal)} cal · ${fmtServing(e.qty, e.servingLabel)}`].filter(Boolean).join(' · ')}
                  onClick={async () => nav.push(<FoodDetailScreen subject={await subjectForItem(e)} target={target} />)}
                  right={plusBtn(() => quickLogRecent(e), e.name)}
                />
              ))}
            </Group>
          )}
          {local.meals.length > 0 && <Group title={q ? 'Meals' : local.slotMeals.length ? 'Other saved meals' : 'Saved meals'}>{local.meals.map(mealRow)}</Group>}
          {local.foods.length > 0 && <Group title={q ? 'Foods' : 'Favorites'}>{local.foods.map(foodRow)}</Group>}
          {q && !local.foods.length && !local.meals.length && <Empty>Nothing saved matches “{q}”.</Empty>}
          {!q && !recent?.length && !local.slotMeals.length && !local.meals.length && !local.foods.length && (
            <Empty>
              Search above to find foods in the USDA and Open Food Facts databases, scan a barcode, or create your own food.
            </Empty>
          )}
          {q && (
            <button className="btn ghost block" onClick={() => runSearch()}>
              <Icon name="search" size={18} /> Search databases for “{q}”
            </button>
          )}
        </>
      )}

      {tab === 'db' && (
        <>
          {!searched && <Empty>Type a food and press Search. Generic foods come from USDA, packaged foods from USDA and Open Food Facts.</Empty>}
          {searched && usingDemoKey && (
            <div className="banner">
              <div style={{ flex: 1 }}>
                USDA's shared demo key only allows a few searches an hour. Get a free personal key (takes a minute) and paste it in Settings.
              </div>
              <button className="btn sm ghost" onClick={() => nav.push(<SettingsScreen />)}>
                Settings
              </button>
            </div>
          )}
          {searched && (
            <>
              <SourceList title="USDA FoodData Central" state={usda} onOpen={openHit} opening={opening} onFix={() => nav.push(<SettingsScreen />)} />
              <SourceList title="Open Food Facts" state={off} onOpen={openHit} opening={opening} />
            </>
          )}
        </>
      )}
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <div className="section-label">{title}</div>
      <div className="list">{children}</div>
    </>
  );
}

function SourceList({
  title,
  state,
  onOpen,
  opening,
  onFix,
}: {
  title: string;
  state: SourceState;
  onOpen: (h: SearchHit) => void;
  opening: string;
  onFix?: () => void;
}) {
  return (
    <>
      <div className="section-label">
        {title}
        {state.loading && <Spinner />}
      </div>
      {state.error ? (
        <div className="banner warn">
          <div style={{ flex: 1 }}>{state.error}</div>
          {onFix && /Settings/.test(state.error) && (
            <button className="btn sm ghost" onClick={onFix}>
              Settings
            </button>
          )}
        </div>
      ) : !state.loading && state.hits.length === 0 ? (
        <div className="list">
          <div className="row muted">No results</div>
        </div>
      ) : state.hits.length > 0 ? (
        <div className="list">
          {state.hits.map((h) => (
            <Row
              key={h.key}
              title={h.name}
              sub={[h.brand, h.subtitle].filter(Boolean).join(' · ')}
              onClick={() => onOpen(h)}
              right={opening === h.key ? <Spinner /> : <span className="chev"><Icon name="chev" size={18} /></span>}
            />
          ))}
        </div>
      ) : null}
    </>
  );
}
