// Dates are stored as local "YYYY-MM-DD" strings so a day never shifts with time zones.

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayStr(): string {
  return toDateStr(new Date());
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(s: string): number {
  return parseDate(s).getDay();
}

/** Monday of the week containing `s`. */
export function startOfWeek(s: string): string {
  const wd = weekday(s);
  return addDays(s, wd === 0 ? -6 : 1 - wd);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
}

export function dateRange(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDays(start, i));
}

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Display order for the week: Monday first. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** A sensible default meal slot for "right now": breakfast, lunch, dinner, then snacks. */
export function mealIndexForNow(mealCount: number, now = new Date()): number {
  const h = now.getHours() + now.getMinutes() / 60;
  const idx = h < 10.5 ? 0 : h < 15 ? 1 : h < 21 ? 2 : 3;
  return Math.max(0, Math.min(mealCount - 1, idx));
}

export function fmtShort(s: string): string {
  return parseDate(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function fmtDayLabel(s: string, today = todayStr()): string {
  const diff = daysBetween(today, s);
  if (diff === 0) return 'Today';
  if (diff === -1) return 'Yesterday';
  if (diff === 1) return 'Tomorrow';
  return parseDate(s).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
