/**
 * One by one entry (mockup row "One by one entry on a phone"): one student at a time with a big
 * number pad. The marks typed here go into the same draft as the list, so closing it keeps them
 * on the list with the save bar.
 *
 * Order of the boxes:
 * - "Student by student" (default): CQ, then MCQ, then the next roll.
 * - "One type at a time": CQ for every roll, then from the first roll again with MCQ.
 * A box over its limit blocks moving on and saving. Leaving a part empty after typing another
 * part asks once ("MCQ is empty. Type 0 if … got zero, or go on and leave it empty").
 */
import type { MarkColumn } from './entry';

export type QuickOrder = 'student' | 'type';

export interface QuickState {
  /** Index into the students of the subject. */
  index: number;
  /** Index into the entry columns. */
  field: number;
  order: QuickOrder;
  /** The "is empty, type 0…" warning is showing for this student. */
  warned: boolean;
  /** Reached the end of the list. */
  done: boolean;
}

export const quickStart = (index = 0, order: QuickOrder = 'student'): QuickState => ({
  index,
  field: 0,
  order,
  warned: false,
  done: false,
});

export interface QuickContext {
  cols: readonly MarkColumn[];
  /** Number of students. */
  count: number;
  /** Text of each box of the current student. */
  texts: readonly string[];
}

const isOver = (text: string, max: number) => text !== '' && Number(text) > max;

export const fieldOver = (ctx: QuickContext, field: number) =>
  isOver(ctx.texts[field] ?? '', ctx.cols[field]?.max ?? 0);

const typeOrder = (s: QuickState, ctx: QuickContext) => s.order === 'type' && ctx.cols.length > 1;

/** What the Next button does from here. */
export type QuickStep =
  | { kind: 'field'; field: number }
  | { kind: 'warn'; field: number }
  | { kind: 'student'; index: number; field: number }
  | { kind: 'done' };

export function nextStep(s: QuickState, ctx: QuickContext): QuickStep {
  const last = ctx.cols.length - 1;
  if (typeOrder(s, ctx)) {
    if (s.index < ctx.count - 1) return { kind: 'student', index: s.index + 1, field: s.field };
    if (s.field < last) return { kind: 'student', index: 0, field: s.field + 1 };
    return { kind: 'done' };
  }
  if (s.field < last) return { kind: 'field', field: s.field + 1 };
  const empty = ctx.texts.findIndex((t) => t === '');
  const any = ctx.texts.some((t) => t !== '');
  if (any && empty >= 0 && !s.warned) return { kind: 'warn', field: empty };
  if (s.index < ctx.count - 1) return { kind: 'student', index: s.index + 1, field: 0 };
  return { kind: 'done' };
}

export function applyStep(s: QuickState, step: QuickStep): QuickState {
  switch (step.kind) {
    case 'field':
      return { ...s, field: step.field };
    case 'warn':
      return { ...s, field: step.field, warned: true };
    case 'student':
      return { ...s, index: step.index, field: step.field, warned: false };
    case 'done':
      return { ...s, warned: false, done: true };
  }
}

/** Next (blocked while the box is over its limit). */
export function goNext(s: QuickState, ctx: QuickContext): QuickState {
  if (fieldOver(ctx, s.field)) return s;
  return applyStep(s, nextStep(s, ctx));
}

/** Skip roll: the next student without asking about empty boxes. */
export function skip(s: QuickState, ctx: QuickContext): QuickState {
  if (fieldOver(ctx, s.field)) return s;
  if (s.index >= ctx.count - 1) return { ...s, warned: false, done: true };
  return { ...s, index: s.index + 1, field: typeOrder(s, ctx) ? s.field : 0, warned: false };
}

/** Previous student (‹ in the header). */
export function back(s: QuickState, ctx: QuickContext): QuickState {
  if (fieldOver(ctx, s.field) || s.index === 0) return s;
  return { ...s, index: s.index - 1, field: typeOrder(s, ctx) ? s.field : 0, warned: false };
}

/** The Next button's label: it says where it goes. */
export function nextLabel(
  s: QuickState,
  ctx: QuickContext,
  rollAt: (index: number) => number,
): string {
  const step = nextStep(s, ctx);
  const empty = ctx.cols[ctx.texts.findIndex((t) => t === '')];
  if (s.warned && empty && (step.kind === 'student' || step.kind === 'done')) {
    return `Go on, leave ${empty.label} empty`;
  }
  switch (step.kind) {
    case 'field':
    case 'warn':
      return `Next: ${ctx.cols[step.field]!.label}`;
    case 'student':
      return typeOrder(s, ctx)
        ? `Next: roll ${rollAt(step.index)} ${ctx.cols[step.field]!.label}`
        : `Next student, roll ${rollAt(step.index)}`;
    case 'done':
      return 'Finish';
  }
}

/** Number pad: a digit, Clear or ⌫ on the box's text (3 digits at most). */
export function pressKey(text: string, key: string): string {
  if (key === 'Clear') return '';
  if (key === '⌫') return text.slice(0, -1);
  if (!/^\d$/.test(key)) return text;
  return (text + key).replace(/^0+(?=\d)/, '').slice(0, 3);
}

export type QuickNote =
  | { tone: 'over'; text: string }
  | { tone: 'warn'; text: string }
  | { tone: 'info'; text: string };

export function quickNote(
  s: QuickState,
  ctx: QuickContext,
  rolls: { roll: number; first: number; last: number },
): QuickNote {
  const cur = ctx.cols[s.field];
  const name = (label: string) => (label === 'Marks' ? 'The mark' : label);
  if (cur && fieldOver(ctx, s.field)) {
    const typed = ctx.texts[s.field];
    const text = `${name(cur.label)} is out of ${cur.max}, so ${typed} is too high.`;
    return { tone: 'over', text: `${text} Fix it to move on or save.` };
  }
  const empty = ctx.texts.findIndex((t) => t === '');
  if (s.warned && empty >= 0) {
    const text = `${ctx.cols[empty]!.label} is empty. Type 0 if roll ${rolls.roll} got zero,`;
    return { tone: 'warn', text: `${text} or go on and leave it empty for now.` };
  }
  if (typeOrder(s, ctx) && cur) {
    const then = ctx.cols[s.field + 1];
    if (!then) return { tone: 'info', text: `${cur.label} for every roll. This is the last part.` };
    const again = `it starts again from roll ${rolls.first} with ${then.label}.`;
    return {
      tone: 'info',
      text: `${cur.label} for every roll first. After roll ${rolls.last} ${again}`,
    };
  }
  if (ctx.cols.length > 1) {
    const order = ctx.cols.map((c) => c.label).join(', then ');
    return {
      tone: 'info',
      text: `Each roll goes ${order}, then the next roll. Tap any box to change it.`,
    };
  }
  return {
    tone: 'info',
    text: `One mark out of ${cur?.max ?? 0} per student. Next goes to the next roll.`,
  };
}
