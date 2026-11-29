import { db } from '../db';
import { copyEntries, deleteEntries, setPlanned } from '../data';
import { useEntries, useHasOverride, useSettings, useTarget } from '../hooks';
import { useNav } from '../nav';
import { addDays, fmtDayLabel, todayStr } from '../lib/dates';
import { fmtG, fmtKcal, fmtServing, itemTotal, sumItems } from '../lib/nutrition';
import type { LogEntry } from '../types';
import { ActionSheet, CalorieRing, Icon, MacroBar, MACROS, Row, Screen, Spinner, SplitBar } from '../ui';
import { AddFoodScreen } from './AddFood';
import { ExtraNutrients, openEntry } from './FoodDetail';
import { MealEditorScreen } from './MealEditor';
import { CalculatorScreen } from './Calculator';
import { CopySheet, DatePickerSheet, DayTypeSheet, toItem } from './shared';

export function DiaryScreen() {
  const nav = useNav();
  const { date, setDate } = nav;
  const settings = useSettings();
  const entries = useEntries(date);
  const target = useTarget(date);
  const hasOverride = useHasOverride(date);
  const today = todayStr();

  const header = {
    left: (
      <button className="icon-btn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
        <Icon name="back" />
      </button>
    ),
    title: (
      <button className="link" style={{ color: 'var(--ink)', fontWeight: 600, fontSize: 17 }} onClick={() => nav.sheet(<DatePickerSheet value={date} onPick={setDate} />)}>
        {fmtDayLabel(date)} <span className="muted" style={{ fontSize: 13 }}>▾</span>
      </button>
    ),
  };

  if (!settings || !entries || !target) {
    return (
      <Screen {...header}>
        <div className="empty">
          <Spinner />
        </div>
      </Screen>
    );
  }

  const eatenEntries = entries.filter((e) => !e.planned);
  const plannedEntries = entries.filter((e) => e.planned);
  const eaten = sumItems(eatenEntries);
  const planned = sumItems(plannedEntries);
  const remaining = target.kcal - eaten.kcal;
  const future = date > today;
  const mealCount = settings.mealNames.length;
  const mealOf = (e: LogEntry) => Math.min(e.meal, mealCount - 1);

  async function copyFromDay(from: string, meal?: number) {
    let rows = await db.entries.where('date').equals(from).toArray();
    if (meal != null) rows = rows.filter((e) => mealOf(e) === meal);
    if (!rows.length) {
      nav.toast(`Nothing logged ${fmtDayLabel(from).toLowerCase()}${meal != null ? ` for ${settings!.mealNames[meal]}` : ''}`);
      return;
    }
    const n = await copyEntries(rows, date);
    nav.toast(`Copied ${n} item${n === 1 ? '' : 's'} from ${fmtDayLabel(from).toLowerCase()}`);
  }

  function dayMenu() {
    nav.sheet(
      <ActionSheet
        title={fmtDayLabel(date)}
        actions={[
          { label: 'Copy yesterday into this day', onClick: () => copyFromDay(addDays(date, -1)) },
          { label: 'Copy this day to…', onClick: () => nav.sheet(<CopySheet entries={entries!} fromDate={date} />), hidden: !entries!.length },
          { label: 'Mark everything eaten', onClick: () => setPlanned(plannedEntries.map((e) => e.id!), false), hidden: !plannedEntries.length },
          { label: 'Change target for this day', onClick: () => nav.sheet(<DayTypeSheet date={date} onEditTargets={() => nav.setTab('goals')} />) },
          {
            label: 'Clear this day',
            destructive: true,
            hidden: !entries!.length,
            onClick: async () => {
              if (confirm(`Delete all ${entries!.length} entries for ${fmtDayLabel(date)}?`)) await deleteEntries(entries!.map((e) => e.id!));
            },
          },
        ]}
      />,
    );
  }

  return (
    <Screen
      {...header}
      right={
        <div style={{ display: 'flex' }}>
          <button className="icon-btn" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
            <Icon name="next" />
          </button>
          <button className="icon-btn" aria-label="Day options" onClick={dayMenu}>
            <Icon name="more" />
          </button>
        </div>
      }
    >
      {!settings.profile && date === today && (
        <button className="banner" style={{ border: 0, width: '100%', textAlign: 'left', color: 'inherit' }} onClick={() => nav.push(<CalculatorScreen />)}>
          <span style={{ color: 'var(--accent)' }}>
            <Icon name="goals" />
          </span>
          <span style={{ flex: 1 }}>
            <b>Set your goals.</b> Work out your calorie burn and macro targets in a minute, instead of the 2,000-calorie placeholder.
          </span>
          <span className="chev">
            <Icon name="chev" size={18} />
          </span>
        </button>
      )}
      {future && <div className="banner">Planning ahead: food added to {fmtDayLabel(date)} is saved as planned. Tick items off as you eat them.</div>}

      <div className="card">
        <div className="summary">
          <CalorieRing eaten={eaten.kcal} planned={planned.kcal} target={target.kcal} />
          <div className="summary-stats">
            <span className="k">Target</span>
            <span className="v">{fmtKcal(target.kcal)}</span>
            <span className="k">Eaten</span>
            <span className="v">{fmtKcal(eaten.kcal)}</span>
            {planned.kcal > 0 && (
              <>
                <span className="k">Planned</span>
                <span className="v">{fmtKcal(planned.kcal)}</span>
              </>
            )}
            <span className="k total">{remaining >= 0 ? 'Remaining' : 'Over'}</span>
            <span className={`v total ${remaining < 0 ? 'over' : ''}`}>{fmtKcal(Math.abs(remaining))}</span>
            {planned.kcal > 0 && (
              <>
                <span className="k small">After plan</span>
                <span className={`v small ${remaining - planned.kcal < 0 ? 'over' : 'ink-2'}`}>
                  {remaining - planned.kcal < 0 ? `${fmtKcal(planned.kcal - remaining)} over` : `${fmtKcal(remaining - planned.kcal)} left`}
                </span>
              </>
            )}
          </div>
        </div>
        <div className="macro-bars">
          {MACROS.map((m) => (
            <MacroBar key={m.key} macro={m.key} eaten={eaten[m.key]} planned={planned[m.key]} target={target[m.key]} />
          ))}
        </div>
        <div style={{ marginTop: 14 }}>
          <button className="chip" onClick={() => nav.sheet(<DayTypeSheet date={date} onEditTargets={() => nav.setTab('goals')} />)}>
            <Icon name="goals" size={15} />
            {target.name}
            {hasOverride ? ' · this day only' : ''}
            <span className="muted">▾</span>
          </button>
        </div>
      </div>

      {settings.mealNames.map((name, i) => (
        <MealSection key={i} index={i} name={name} date={date} entries={entries.filter((e) => mealOf(e) === i)} onCopyYesterday={() => copyFromDay(addDays(date, -1), i)} />
      ))}

      {eatenEntries.length > 0 && (
        <>
          <div className="section-label">Nutrition eaten</div>
          <div className="card">
            <SplitBar n={eaten} />
            <ExtraNutrients n={eaten} fiberGoal={target.fiber} />
          </div>
        </>
      )}
    </Screen>
  );
}

function MealSection({
  index,
  name,
  date,
  entries,
  onCopyYesterday,
}: {
  index: number;
  name: string;
  date: string;
  entries: LogEntry[];
  onCopyYesterday: () => void;
}) {
  const nav = useNav();
  const total = sumItems(entries);
  const plannedIds = entries.filter((e) => e.planned).map((e) => e.id!);

  function menu() {
    nav.sheet(
      <ActionSheet
        title={name}
        actions={[
          { label: 'Save as a meal', hidden: !entries.length, onClick: () => nav.push(<MealEditorScreen initialItems={entries.map(toItem)} initialName={name} />) },
          { label: 'Copy to another day…', hidden: !entries.length, onClick: () => nav.sheet(<CopySheet entries={entries} fromDate={date} defaultMeal={index} />) },
          { label: `Copy yesterday's ${name.toLowerCase()}`, onClick: onCopyYesterday },
          { label: 'Mark all eaten', hidden: !plannedIds.length, onClick: () => setPlanned(plannedIds, false) },
          {
            label: `Clear ${name.toLowerCase()}`,
            destructive: true,
            hidden: !entries.length,
            onClick: async () => {
              if (confirm(`Delete ${entries.length} item${entries.length === 1 ? '' : 's'} from ${name}?`)) await deleteEntries(entries.map((e) => e.id!));
            },
          },
        ]}
      />,
    );
  }

  return (
    <div className="list">
      <div className="row" style={{ paddingTop: 12, paddingBottom: 8 }}>
        <div className="row-main">
          <div style={{ fontWeight: 600, fontSize: 17 }}>{name}</div>
          {entries.length > 0 && (
            <div className="row-sub num">
              P {fmtG(total.protein)} · C {fmtG(total.carbs)} · F {fmtG(total.fat)}
            </div>
          )}
        </div>
        <div className="row-value" style={{ fontWeight: 600, color: 'var(--ink)' }}>
          {entries.length > 0 ? fmtKcal(total.kcal) : ''}
        </div>
        <button className="icon-btn" aria-label={`${name} options`} onClick={menu} style={{ marginRight: -10 }}>
          <Icon name="more" />
        </button>
      </div>
      {entries.map((e) => (
        <Row
          key={e.id}
          className={e.planned ? 'planned' : ''}
          left={
            e.planned ? (
              <button
                className="check"
                aria-label={`Mark ${e.name} eaten`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  setPlanned([e.id!], false);
                  nav.toast(`${e.name} marked eaten`);
                }}
              >
                <Icon name="check" size={14} />
              </button>
            ) : undefined
          }
          title={
            <>
              {e.name}
              {e.planned && <span className="tag">Planned</span>}
            </>
          }
          sub={[e.kind === 'quick' ? 'Quick add' : e.brand, fmtServing(e.qty, e.servingLabel)].filter(Boolean).join(' · ')}
          value={fmtKcal(itemTotal(e).kcal)}
          onClick={() => openEntry(nav, e)}
        />
      ))}
      <button className="row add-row" onClick={() => nav.push(<AddFoodScreen date={date} meal={index} />)}>
        <Icon name="plus" size={18} /> Add food
      </button>
    </div>
  );
}
