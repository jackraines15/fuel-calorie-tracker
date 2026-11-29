import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { NavContext, type Nav, type Tab } from './nav';
import { Icon } from './ui';
import { todayStr } from './lib/dates';
import { DiaryScreen } from './screens/Diary';
import { PlanScreen } from './screens/Plan';
import { LibraryScreen } from './screens/Library';
import { ProgressScreen } from './screens/Progress';
import { GoalsScreen } from './screens/Goals';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'diary', label: 'Diary', icon: 'diary' },
  { id: 'plan', label: 'Plan', icon: 'plan' },
  { id: 'foods', label: 'Foods', icon: 'foods' },
  { id: 'progress', label: 'Progress', icon: 'progress' },
  { id: 'goals', label: 'Goals', icon: 'goals' },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('diary');
  const [date, setDate] = useState(todayStr());
  const [stack, setStack] = useState<{ id: number; el: ReactNode }[]>([]);
  const [sheet, setSheet] = useState<ReactNode | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const nextId = useRef(1);
  const toastTimer = useRef<number | undefined>(undefined);
  const lastToday = useRef(todayStr());

  // If the app sits open past midnight, move "today" forward with it.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const now = todayStr();
      if (now !== lastToday.current) {
        setDate((d) => (d === lastToday.current ? now : d));
        lastToday.current = now;
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const push = useCallback((el: ReactNode) => setStack((s) => [...s, { id: nextId.current++, el }]), []);
  const pop = useCallback((n = 1) => setStack((s) => s.slice(0, Math.max(0, s.length - n))), []);
  const popAll = useCallback(() => setStack([]), []);
  const replace = useCallback((el: ReactNode) => setStack((s) => [...s.slice(0, -1), { id: nextId.current++, el }]), []);
  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 2200);
  }, []);
  const changeTab = useCallback((t: Tab) => {
    setStack([]);
    setTab(t);
  }, []);

  const nav: Nav = useMemo(
    () => ({ tab, setTab: changeTab, date, setDate, push, pop, popAll, replace, sheet: setSheet, toast }),
    [tab, changeTab, date, push, pop, popAll, replace, toast],
  );

  return (
    <NavContext.Provider value={nav}>
      <div className="app">
        {tab === 'diary' && <DiaryScreen />}
        {tab === 'plan' && <PlanScreen />}
        {tab === 'foods' && <LibraryScreen />}
        {tab === 'progress' && <ProgressScreen />}
        {tab === 'goals' && <GoalsScreen />}

        <nav className="tabbar">
          {TABS.map((t) => (
            <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} onClick={() => changeTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
              <Icon name={t.icon} size={24} />
              {t.label}
            </button>
          ))}
        </nav>

        {stack.map((s) => (
          <div key={s.id} className="stack-layer">
            {s.el}
          </div>
        ))}

        {sheet}
        {toastMsg && (
          <div className="toast" role="status">
            {toastMsg}
          </div>
        )}
      </div>
    </NavContext.Provider>
  );
}
