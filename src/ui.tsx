import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useNav } from './nav';
import { fmtG, fmtKcal, macroSplit, parseQty, round, type Nutrients } from './lib/nutrition';

// ---------- icons ----------

const PATHS: Record<string, ReactNode> = {
  diary: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2.5" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  plan: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  foods: (
    <>
      <path d="M3.5 11h17a8.5 8.5 0 0 1-17 0Z" />
      <path d="M12 3.5v4M8 5v2.5M16 5v2.5" />
    </>
  ),
  progress: <path d="M4 20V11M10 20V5M16 20v-6M21 20H3" />,
  goals: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  chev: <path d="M9.5 6l6 6-6 6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  barcode: <path d="M4 6v12M7 6v12M10.5 6v12M13 6v12M16.5 6v12M20 6v12" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.4" fill="currentColor" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.4" fill="currentColor" />
    </>
  ),
  star: <path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8Z" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" />
    </>
  ),
  bolt: <path d="M13 3L5 13.5h6L10 21l8-10.5h-6Z" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />,
  scale: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M8 9a5.5 5.5 0 0 1 8 0l-2.5 2.5a2 2 0 0 0-3 0Z" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
};

export function Icon({ name, size = 22, filled = false }: { name: string; size?: number; filled?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

// ---------- screen chrome ----------

interface ScreenProps {
  title?: ReactNode;
  /** Large iOS-style title for tab roots. */
  largeTitle?: ReactNode;
  back?: boolean | string;
  onBack?: () => void;
  left?: ReactNode;
  right?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

export function Screen({ title, largeTitle, back, onBack, left, right, footer, children }: ScreenProps) {
  const nav = useNav();
  const backBtn = back ? (
    <button className="icon-btn" onClick={onBack ?? (() => nav.pop())} aria-label="Back">
      {typeof back === 'string' ? back : <><Icon name="back" /> Back</>}
    </button>
  ) : null;
  return (
    <div className="screen">
      <header className="screen-header">
        <div className="header-bar">
          <div>{left ?? backBtn}</div>
          <div className="header-title">{title}</div>
          <div>{right}</div>
        </div>
        {largeTitle && <div className="large-title">{largeTitle}</div>}
      </header>
      <div className={`screen-body${footer ? ' has-footer' : ''}`}>{children}</div>
      {footer && <div className="screen-footer">{footer}</div>}
    </div>
  );
}

// ---------- lists ----------

export function Row({
  title,
  sub,
  value,
  onClick,
  chevron,
  left,
  right,
  className = '',
}: {
  title: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  left?: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  const inner = (
    <>
      {left}
      <div className="row-main">
        <div className="row-title">{title}</div>
        {sub != null && sub !== '' && <div className="row-sub">{sub}</div>}
      </div>
      {value != null && <div className="row-value">{value}</div>}
      {right}
      {chevron && (
        <span className="chev">
          <Icon name="chev" size={18} />
        </span>
      )}
    </>
  );
  // A row with its own buttons inside can't itself be a <button>.
  if (onClick && !right && !left)
    return (
      <button className={`row ${className}`} onClick={onClick}>
        {inner}
      </button>
    );
  return (
    <div
      className={`row ${onClick ? 'tappable' : ''} ${className}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
    >
      {inner}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- inputs ----------

/** A number box that accepts "1.5", "1/2", "1 1/2" and doesn't fight you while typing. */
export function NumInput({
  value,
  onChange,
  placeholder = '0',
  decimals = 2,
  autoFocus,
  className,
  ariaLabel,
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  placeholder?: string;
  decimals?: number;
  autoFocus?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const show = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '' : String(round(v, decimals)));
  const [text, setText] = useState(show(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <input
      className={className}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      value={text}
      autoFocus={autoFocus}
      aria-label={ariaLabel}
      onFocus={(e) => {
        focused.current = true;
        // A box showing "0" starts empty, so typing "11" can't become "011" or "110".
        if (parseQty(text) === 0) setText('');
        const t = e.currentTarget;
        setTimeout(() => t.select(), 0);
      }}
      onBlur={() => {
        focused.current = false;
        setText(show(value));
      }}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseQty(e.target.value));
      }}
    />
  );
}

export function NumField({
  label,
  value,
  onChange,
  unit,
  placeholder,
  decimals,
}: {
  label: ReactNode;
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  unit?: string;
  placeholder?: string;
  decimals?: number;
}) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <NumInput value={value} onChange={onChange} placeholder={placeholder} decimals={decimals} ariaLabel={typeof label === 'string' ? label : undefined} />
      {unit != null && <span className="unit">{unit}</span>}
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  label?: ReactNode;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="field">
      {label && <span className="label" style={{ flex: 'none', minWidth: 90 }}>{label}</span>}
      <input
        className="wide"
        type="text"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoCapitalize="sentences"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: ReactNode;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <select
        value={String(value)}
        onChange={(e) => {
          const o = options.find((x) => String(x.value) === e.target.value);
          if (o) onChange(o.value);
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="chev muted">
        <Icon name="chev" size={16} />
      </span>
    </label>
  );
}

// ---------- sheets ----------

export function Sheet({ title, children }: { title?: ReactNode; children: ReactNode }) {
  const nav = useNav();
  return (
    <>
      <div className="sheet-backdrop" onClick={() => nav.sheet(null)} />
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-grip" />
        {title && <div className="sheet-title">{title}</div>}
        {children}
      </div>
    </>
  );
}

export interface SheetAction {
  label: string;
  onClick: () => void;
  destructive?: boolean;
  hidden?: boolean;
}

export function ActionSheet({ title, actions }: { title?: ReactNode; actions: SheetAction[] }) {
  const nav = useNav();
  return (
    <Sheet title={title}>
      <div className="list action-list">
        {actions
          .filter((a) => !a.hidden)
          .map((a) => (
            <button
              key={a.label}
              className={`row ${a.destructive ? 'destructive' : ''}`}
              onClick={() => {
                nav.sheet(null);
                a.onClick();
              }}
            >
              {a.label}
            </button>
          ))}
      </div>
      <button className="btn secondary block" onClick={() => nav.sheet(null)}>
        Cancel
      </button>
    </Sheet>
  );
}

// ---------- figures ----------

const MACRO_COLOR = { protein: 'var(--protein)', carbs: 'var(--carbs)', fat: 'var(--fat)' } as const;
export const MACROS = [
  { key: 'protein', label: 'Protein', short: 'P' },
  { key: 'carbs', label: 'Carbs', short: 'C' },
  { key: 'fat', label: 'Fat', short: 'F' },
] as const;
export type MacroKey = (typeof MACROS)[number]['key'];
export const macroColor = (k: MacroKey) => MACRO_COLOR[k];

/** Calorie ring: eaten (solid), planned (faint, continues the arc), remaining in the middle. */
export function CalorieRing({ eaten, planned, target, size = 128 }: { eaten: number; planned: number; target: number; size?: number }) {
  const stroke = 11;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const t = target > 0 ? target : 1;
  const over = eaten > target && target > 0;
  const eatenFrac = Math.min(1, eaten / t);
  const plannedFrac = Math.max(0, Math.min(1 - eatenFrac, planned / t));
  const remaining = target - eaten;
  const color = over ? 'var(--critical)' : 'var(--accent)';
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }} role="img" aria-label={`${fmtKcal(Math.abs(remaining))} calories ${over ? 'over' : 'left'}`}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent-soft)" strokeWidth={stroke} />
        {plannedFrac > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--accent)"
            strokeOpacity={0.38}
            strokeWidth={stroke}
            strokeDasharray={`${plannedFrac * c} ${c}`}
            strokeDashoffset={-eatenFrac * c}
          />
        )}
        {eatenFrac > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${eatenFrac * c} ${c}`}
          />
        )}
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ fontSize: size > 110 ? 28 : 20, fontWeight: 700, letterSpacing: '-0.02em' }}>{fmtKcal(Math.abs(remaining))}</div>
        <div className={over ? 'over small' : 'ink-2 small'} style={{ fontWeight: 500 }}>
          {over ? '▲ over' : 'left'}
        </div>
      </div>
    </div>
  );
}

/** Thin meter for one macro: eaten solid, planned faint, over-target shown in text. */
export function MacroBar({ macro, eaten, planned = 0, target }: { macro: MacroKey; eaten: number; planned?: number; target: number }) {
  const meta = MACROS.find((m) => m.key === macro)!;
  const t = target > 0 ? target : 1;
  const ef = Math.min(1, eaten / t);
  const pf = Math.max(0, Math.min(1 - ef, planned / t));
  const left = target - eaten;
  const color = macroColor(macro);
  return (
    <div>
      <div className="mbar-head">
        <span className="name">
          <span className="swatch" style={{ background: color }} />
          {meta.label}
        </span>
        <span className="num">
          <b>{fmtG(eaten)}</b>
          <span className="ink-2"> / {fmtG(target)} g</span>
          <span className={left < 0 ? 'over' : 'muted'} style={{ marginLeft: 8 }}>
            {left < 0 ? `${fmtG(-left)} over` : `${fmtG(left)} left`}
          </span>
        </span>
      </div>
      <div className="mbar-track" style={{ background: `color-mix(in srgb, ${color} 16%, transparent)` }}>
        {pf > 0 && <span style={{ left: 0, width: `${(ef + pf) * 100}%`, background: color, opacity: 0.38 }} />}
        <span style={{ left: 0, width: `${ef * 100}%`, background: color }} />
      </div>
    </div>
  );
}

/** One whole split into protein / carbs / fat by calories, with a legend. */
export function SplitBar({ n, showGrams = true }: { n: Nutrients; showGrams?: boolean }) {
  const s = macroSplit(n);
  const parts = MACROS.map((m) => ({ ...m, pct: s[m.key], g: n[m.key] }));
  const any = parts.some((p) => p.pct > 0);
  return (
    <div>
      <div className="split-bar" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round(p.pct)}%`).join(', ')}>
        {any ? (
          parts.filter((p) => p.pct > 0).map((p) => <span key={p.key} style={{ flex: p.pct, background: macroColor(p.key) }} />)
        ) : (
          <span style={{ flex: 1, background: 'var(--seg-bg)' }} />
        )}
      </div>
      <div className="legend">
        {parts.map((p) => (
          <span key={p.key}>
            <span className="swatch" style={{ background: macroColor(p.key) }} />
            {p.label} {showGrams && <b className="num" style={{ color: 'var(--ink)' }}>{fmtG(p.g)}g</b>} <span className="muted">{Math.round(p.pct)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Spinner() {
  return <span className="spinner" aria-label="Loading" />;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
