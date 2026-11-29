import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { toggleFavoriteFood, toggleFavoriteMeal } from '../data';
import { useNav } from '../nav';
import { defaultPortion, matchesQuery, mealPerServing } from '../lib/foods';
import { fmtKcal, fmtServing, scale } from '../lib/nutrition';
import { foodServings } from '../lib/foods';
import { ActionSheet, Empty, Icon, Row, Screen, Segmented } from '../ui';
import { FoodEditorScreen } from './FoodEditor';
import { MealEditorScreen } from './MealEditor';

type Sort = 'recent' | 'az' | 'protein';

/** Your saved foods and meals. */
export function LibraryScreen() {
  const nav = useNav();
  const [tab, setTab] = useState<'foods' | 'meals'>('meals');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const foods = useLiveQuery(() => db.foods.toArray(), []);
  const meals = useLiveQuery(() => db.meals.toArray(), []);

  const foodList = useMemo(() => {
    if (!foods) return [];
    const list = foods.filter((f) => matchesQuery(`${f.name} ${f.brand ?? ''}`, query));
    const per = (f: (typeof list)[number]) => {
      const p = defaultPortion(f);
      const s = foodServings(f).find((x) => x.label === p.label)!;
      return scale(f.nutrients, s.mult * p.qty);
    };
    const density = (f: (typeof list)[number]) => (f.nutrients.kcal > 0 ? (f.nutrients.protein * 4) / f.nutrients.kcal : 0);
    return list
      .map((f) => ({ f, n: per(f), p: defaultPortion(f) }))
      .sort((a, b) =>
        sort === 'az'
          ? a.f.name.localeCompare(b.f.name)
          : sort === 'protein'
            ? density(b.f) - density(a.f)
            : Number(!!b.f.favorite) - Number(!!a.f.favorite) || b.f.lastUsed - a.f.lastUsed || b.f.updatedAt - a.f.updatedAt,
      );
  }, [foods, query, sort]);

  const mealList = useMemo(() => {
    if (!meals) return [];
    const list = meals.filter((m) => matchesQuery(m.name, query)).map((m) => ({ m, n: mealPerServing(m) }));
    const density = (x: (typeof list)[number]) => (x.n.kcal > 0 ? (x.n.protein * 4) / x.n.kcal : 0);
    return list.sort((a, b) =>
      sort === 'az'
        ? a.m.name.localeCompare(b.m.name)
        : sort === 'protein'
          ? density(b) - density(a)
          : Number(!!b.m.favorite) - Number(!!a.m.favorite) || b.m.lastUsed - a.m.lastUsed || b.m.updatedAt - a.m.updatedAt,
    );
  }, [meals, query, sort]);

  const star = (on: boolean | undefined, onClick: () => void) => (
    <button
      className="icon-btn"
      style={{ color: on ? 'var(--accent)' : 'var(--axis)', marginRight: -8 }}
      aria-label={on ? 'Unfavorite' : 'Favorite'}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <Icon name="star" size={20} filled={!!on} />
    </button>
  );

  return (
    <Screen
      largeTitle="Foods & meals"
      right={
        <button
          className="icon-btn"
          aria-label="Create"
          onClick={() =>
            nav.sheet(
              <ActionSheet
                actions={[
                  { label: 'New meal or recipe', onClick: () => nav.push(<MealEditorScreen />) },
                  { label: 'New food', onClick: () => nav.push(<FoodEditorScreen />) },
                ]}
              />,
            )
          }
        >
          <Icon name="plus" size={26} />
        </button>
      }
    >
      <Segmented
        options={[
          { value: 'meals', label: `Meals${meals ? ` (${meals.length})` : ''}` },
          { value: 'foods', label: `Foods${foods ? ` (${foods.length})` : ''}` },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="search" style={{ marginBottom: 10 }}>
        <Icon name="search" size={18} />
        <input type="search" placeholder={`Search ${tab}`} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        {(
          [
            ['recent', 'Recent'],
            ['az', 'A–Z'],
            ['protein', 'Most protein per calorie'],
          ] as [Sort, string][]
        ).map(([v, l]) => (
          <button key={v} className={`chip ${sort === v ? 'on' : ''}`} onClick={() => setSort(v)}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'meals' && (
        <>
          {mealList.length === 0 ? (
            <Empty>
              {query ? 'No meals match.' : 'Save meals you eat often, or batch recipes (like a chili that makes 6 servings), and log them in one tap.'}
              {!query && (
                <div style={{ marginTop: 14 }}>
                  <button className="btn sm" onClick={() => nav.push(<MealEditorScreen />)}>
                    Create a meal
                  </button>
                </div>
              )}
            </Empty>
          ) : (
            <div className="list">
              {mealList.map(({ m, n }) => (
                <Row
                  key={m.id}
                  title={m.name}
                  sub={`${fmtKcal(n.kcal)} cal · P ${Math.round(n.protein)} · C ${Math.round(n.carbs)} · F ${Math.round(n.fat)} per serving${m.servings !== 1 ? ` · makes ${m.servings}` : ''}`}
                  onClick={() => nav.push(<MealEditorScreen meal={m} />)}
                  right={star(m.favorite, () => toggleFavoriteMeal(m.id!))}
                />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'foods' && (
        <>
          {foodList.length === 0 ? (
            <Empty>
              {query ? 'No foods match.' : 'Foods you create, scan or pick from the database are saved here.'}
              {!query && (
                <div style={{ marginTop: 14 }}>
                  <button className="btn sm" onClick={() => nav.push(<FoodEditorScreen />)}>
                    Create a food
                  </button>
                </div>
              )}
            </Empty>
          ) : (
            <div className="list">
              {foodList.map(({ f, n, p }) => (
                <Row
                  key={f.id}
                  title={f.name}
                  sub={[f.brand, `${fmtKcal(n.kcal)} cal · P ${Math.round(n.protein)} · C ${Math.round(n.carbs)} · F ${Math.round(n.fat)} · ${fmtServing(p.qty, p.label)}`]
                    .filter(Boolean)
                    .join(' · ')}
                  onClick={() => nav.push(<FoodEditorScreen food={f} />)}
                  right={star(f.favorite, () => toggleFavoriteFood(f.id!))}
                />
              ))}
            </div>
          )}
        </>
      )}
    </Screen>
  );
}
