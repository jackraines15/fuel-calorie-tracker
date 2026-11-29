import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

export type Tab = 'diary' | 'plan' | 'foods' | 'progress' | 'goals';

export interface Nav {
  tab: Tab;
  setTab: (t: Tab) => void;
  /** The day shown in the diary (shared with the planner). */
  date: string;
  setDate: (d: string) => void;
  /** Slide a screen in on top. */
  push: (el: ReactNode) => void;
  /** Close the top `n` screens. */
  pop: (n?: number) => void;
  popAll: () => void;
  /** Swap the top screen for another. */
  replace: (el: ReactNode) => void;
  /** Show a bottom sheet (null closes it). */
  sheet: (el: ReactNode | null) => void;
  toast: (msg: string) => void;
}

export const NavContext = createContext<Nav>(null as unknown as Nav);

export function useNav(): Nav {
  return useContext(NavContext);
}
