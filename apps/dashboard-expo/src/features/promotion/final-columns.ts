/**
 * The admin's setup of the final result PDF: which columns print, in what order, under which
 * titles, and how the students are sorted. One setup covers every class; columns that don't apply to a class are skipped there.
 */
import {
  FINAL_RESULT_COLUMN_KEYS,
  FINAL_RESULT_COLUMNS,
  FINAL_RESULT_TITLE_MAX,
  finalResultColumnApplies,
  type FinalResultColumnChoice,
  withheldColumn,
  type FinalResultColumnKey,
  type FinalResultSort,
} from '@school/shared-schemas';

export interface ColumnSetup {
  /** Every column, hidden ones included, so they keep their place. */
  order: FinalResultColumnKey[];
  titles: Partial<Record<FinalResultColumnKey, string>>;
  hidden: FinalResultColumnKey[];
  sort: FinalResultSort;
}
/** The kinds of class page in the PDF being made. */
export interface PageKinds {
  /** A class that promotes: Next Class and New Roll. */
  mid: boolean;
  /** The graduating class: Result. */
  last: boolean;
}

export const DEFAULT_SETUP: ColumnSetup = {
  order: [...FINAL_RESULT_COLUMN_KEYS],
  titles: {},
  hidden: [],
  sort: 'rank',
};

const isKey = (v: unknown): v is FinalResultColumnKey =>
  FINAL_RESULT_COLUMN_KEYS.includes(v as FinalResultColumnKey);
const keys = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter(isKey))] : []);

/** Setup saved on this device; unknown columns are dropped and missing ones added at the end. */
export function parseSetup(raw: string | null): ColumnSetup {
  try {
    const v = JSON.parse(raw ?? '') as Partial<Record<keyof ColumnSetup, unknown>> | null;
    if (!v || typeof v !== 'object') return DEFAULT_SETUP;
    const order = keys(v.order);
    const titles: ColumnSetup['titles'] = {};
    if (v.titles && typeof v.titles === 'object')
      for (const [k, t] of Object.entries(v.titles))
        if (isKey(k) && typeof t === 'string') titles[k] = t.slice(0, FINAL_RESULT_TITLE_MAX);
    return {
      order: [...order, ...FINAL_RESULT_COLUMN_KEYS.filter((k) => !order.includes(k))],
      titles,
      hidden: keys(v.hidden),
      sort: v.sort === 'roll' ? 'roll' : 'rank',
    };
  } catch {
    return DEFAULT_SETUP;
  }
}

/** Title as printed: a blank one falls back to the default. */
export const titleOf = (s: ColumnSetup, k: FinalResultColumnKey) =>
  (s.titles[k] ?? '').replace(/\s+/g, ' ').trim() || FINAL_RESULT_COLUMNS[k];

const appliesTo = (k: FinalResultColumnKey, kinds: PageKinds) =>
  (kinds.mid && finalResultColumnApplies(k, false)) ||
  (kinds.last && finalResultColumnApplies(k, true));

/** Columns printed on one kind of class page. */
export const pageColumns = (s: ColumnSetup, last: boolean) =>
  s.order.filter((k) => !s.hidden.includes(k) && finalResultColumnApplies(k, last));

/** Hiding this column would leave a class with an empty table. */
const isLastShown = (s: ColumnSetup, k: FinalResultColumnKey, kinds: PageKinds) =>
  [kinds.mid ? false : null, kinds.last ? true : null].some((last) => {
    if (last === null) return false;
    const shown = pageColumns(s, last);
    return shown.length === 1 && shown[0] === k;
  });

/** Every page keeps a column, also when the setup was saved for other classes. */
export function withColumns(s: ColumnSetup, kinds: PageKinds): ColumnSetup {
  const empty =
    (kinds.mid && !pageColumns(s, false).length) || (kinds.last && !pageColumns(s, true).length);
  return empty ? { ...s, hidden: s.hidden.filter((k) => k !== 'name') } : s;
}

export interface ColumnRow {
  key: FinalResultColumnKey;
  base: string;
  /** What the title field holds. */
  value: string;
  hidden: boolean;
  /** The eye is off: this is the only column left. */
  locked: boolean;
  warn: boolean;
  note: string;
}

/** The editor's rows: columns that no class in this PDF prints are left out. */
export function columnRows(s: ColumnSetup, kinds: PageKinds, lastName: string): ColumnRow[] {
  const listed = s.order.filter((k) => appliesTo(k, kinds));
  const uses = new Map<string, number>();
  for (const k of listed)
    if (!s.hidden.includes(k)) {
      const t = titleOf(s, k).toLowerCase();
      uses.set(t, (uses.get(t) ?? 0) + 1);
    }
  return listed.map((key) => {
    const base = FINAL_RESULT_COLUMNS[key];
    const value = s.titles[key] ?? base;
    const hidden = s.hidden.includes(key);
    const locked = !hidden && isLastShown(s, key, kinds);
    const blank = !hidden && !value.trim();
    const twice = !hidden && (uses.get(titleOf(s, key).toLowerCase()) ?? 0) > 1;
    const both = kinds.mid && kinds.last;
    const note = hidden
      ? 'Not in the PDF'
      : blank
        ? `Blank prints “${base}”`
        : twice
          ? 'Same title twice'
          : locked
            ? 'Last one, stays'
            : both && !finalResultColumnApplies(key, true)
              ? `Not in ${lastName}`
              : both && !finalResultColumnApplies(key, false)
                ? `${lastName} only`
                : '';
    return { key, base, value, hidden, locked, warn: blank || twice, note };
  });
}

/** Moves a listed column to the place of another; columns not listed keep their neighbours. */
export function moveColumn(
  s: ColumnSetup,
  listed: readonly FinalResultColumnKey[],
  from: number,
  to: number,
): ColumnSetup {
  const key = listed[from];
  const target = listed[Math.max(0, Math.min(to, listed.length - 1))];
  if (key === undefined || target === undefined || key === target) return s;
  const order = s.order.filter((k) => k !== key);
  order.splice(order.indexOf(target) + (to > from ? 1 : 0), 0, key);
  return { ...s, order };
}

export const toggleColumn = (s: ColumnSetup, key: FinalResultColumnKey): ColumnSetup => ({
  ...s,
  hidden: s.hidden.includes(key) ? s.hidden.filter((k) => k !== key) : [...s.hidden, key],
});

export const isDefaultSetup = (s: ColumnSetup) =>
  s.sort === 'rank' &&
  s.hidden.length === 0 &&
  s.order.join() === DEFAULT_SETUP.order.join() &&
  s.order.every((k) => titleOf(s, k) === FINAL_RESULT_COLUMNS[k]);

/** `columns` for the PDF request; undefined = the default PDF. */
export const setupChoices = (s: ColumnSetup): FinalResultColumnChoice[] | undefined =>
  isDefaultSetup(s)
    ? undefined
    : s.order.filter((k) => !s.hidden.includes(k)).map((key) => ({ key, title: titleOf(s, key) }));

// Same rules as the server's PDF (final-result.service.ts), with the text widths estimated.
const TABLE_WIDTH = 515;
const MIN_WIDTH: Record<FinalResultColumnKey, number> = {
  rank: 40,
  name: 120,
  roll: 60,
  total: 50,
  gpa: 40,
  fails: 42,
  next_class: 46,
  new_roll: 52,
  result: 60,
};
/** Column widths of the preview, as shares of the table. */
export function previewWidths(
  s: ColumnSetup,
  cols: readonly FinalResultColumnKey[],
  withheld = false,
): number[] {
  const word = (k: FinalResultColumnKey) =>
    Math.max(
      ...titleOf(s, k)
        .split(' ')
        .map((w) => w.replace(/\p{M}/gu, '').length),
    ) *
      5.6 +
    14;
  const widths = cols.map((k) =>
    Math.max(MIN_WIDTH[k], word(k), withheld && k === withheldColumn(cols) ? 54 : 0),
  );
  const over = widths.reduce((a, b) => a + b, 0) - TABLE_WIDTH;
  const name = cols.indexOf('name');
  if (over < 0 && name >= 0) widths[name]! -= over;
  const total = widths.reduce((a, b) => a + b, 0);
  return widths.map((w) => w / total);
}
