/**
 * Year-End Promotion page logic (dashboard/src/pages/Admin/GenerateResult.tsx +
 * queries/promotion.queries.ts), kept pure so texts and ordering are unit-tested.
 */
import { classSectionLabel } from '@/features/school-classes/model';
import type {
  ChangedResult,
  CorrectionKey,
  CorrectionsPreview,
  CorrectionsResult,
  GenerateResultsOutcome,
  PassRule,
  Placement,
  PromotionPlan,
  PromotionStats,
  ResultClass,
  RunInfo,
  StudentRow,
} from '@/lib/api';

const s = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** "6: 0 · 7: 1 · …" */
/** "6–9: 2 · 10: 0": runs of classes in a row with the same limit share one entry. */
export function passRulesSummary(rules: readonly PassRule[]): string {
  const runs: { from: number; to: number; n: number }[] = [];
  for (const r of [...rules].sort((a, b) => a.class - b.class)) {
    const last = runs.at(-1);
    if (last && last.n === r.max_failed && last.to + 1 === r.class) last.to = r.class;
    else runs.push({ from: r.class, to: r.class, n: r.max_failed });
  }
  return runs.map((r) => `${r.from === r.to ? r.from : `${r.from}–${r.to}`}: ${r.n}`).join(' · ');
}

export const rulesByClass = (rules: readonly PassRule[]): Record<number, number> =>
  Object.fromEntries(rules.map((r) => [r.class, r.max_failed]));

/**
 * Failed subjects / allowed. Generated rows show the saved count; before generation the saved
 * count is still 0, so the live count from the marks entered so far is shown instead.
 */
export function failsText(
  row: StudentRow,
  rules: Record<number, number>,
  live?: Record<number, number>,
) {
  const liveCount =
    row.final_merit > 0 || row.enrollment_id == null ? undefined : live?.[row.enrollment_id];
  const count = liveCount ?? row.fail_count;
  return count === null ? '—' : `${count}/${rules[row.class] ?? 0}`;
}

export const nextSecRoll = (row: StudentRow) =>
  row.next_year_section || row.next_year_roll
    ? `${row.next_year_section || '—'} · ${row.next_year_roll || '—'}`
    : '—';

/** Default-name labels of the entry (first) and final (graduating) class from the stats. */
const entryLabel = (stats: PromotionStats | undefined) =>
  stats ? classSectionLabel(stats.entry_class) : 'the entry class';
const finalLabel = (stats: PromotionStats | undefined) =>
  stats ? classSectionLabel(stats.final_class) : 'the final class';

export function yearSummary(stats: PromotionStats | undefined, year: number): string {
  const p = stats?.promotion;
  return p
    ? `${p.total.toLocaleString()} in classes before ${finalLabel(stats)} · ${p.passed} passed · ${p.failed} failed · ${p.pending} pending · promotes into ${year + 1}`
    : `Promotes into ${year + 1}`;
}

export function stepState(stats: PromotionStats | undefined) {
  const p = stats?.promotion;
  const fin = stats?.graduation;
  return {
    passFailGenerated: (p?.passed ?? 0) + (p?.failed ?? 0) > 0,
    promoted: stats?.promoted ?? false,
    awaitingRoll: stats?.awaiting_roll ?? 0,
    nextYearTotal: stats?.next_year_enrollments ?? 0,
    /** The final class is graduated (or has nobody to graduate). */
    finalDone: (stats?.graduated ?? false) || (fin?.graduated ?? 0) > 0 || fin?.total === 0,
    awaitingRetain: stats?.awaiting_retain ?? 0,
  };
}

export function promotionDetail(stats: PromotionStats | undefined, year: number): string {
  const { awaitingRoll, nextYearTotal } = stepState(stats);
  return [
    `Classes before ${finalLabel(stats)} → ${year + 1}.`,
    awaitingRoll > 0
      ? `${awaitingRoll} failed ${entryLabel(stats)} student${awaitingRoll === 1 ? '' : 's'} have no roll yet — import admissions, then assign.`
      : null,
    nextYearTotal === 0
      ? 'No enrollments there yet — safe to promote.'
      : `${s(nextYearTotal, 'enrollment')} exist — re-running replaces the promoted students’ rows.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function graduationDetail(stats: PromotionStats | undefined): string {
  const c = stats?.graduation;
  const fin = finalLabel(stats);
  if (!c)
    return `Mark passed students of ${fin} graduated; failed students are held until you retain them in ${fin}.`;
  if (c.total === 0) return `No active ${fin} students for this year.`;
  if (stats?.graduated) {
    return `${c.passed} passed · ${c.failed} failed (held until retained in ${fin})`;
  }
  if (c.graduated > 0) return `${c.graduated} graduated · ${c.passed} pending · ${c.failed} failed`;
  return `${c.total} active · ${c.passed} passed · ${c.failed} failed`;
}

export const generateConfirmText = (
  year: number,
  rules: readonly PassRule[],
  group?: Pick<ResultGroup, 'classes' | 'examName' | 'missingMarks'>,
) =>
  [
    group
      ? `Calculate pass/fail and ranks for ${classList(group.classes)} (${group.examName}, ${year}). Other classes are not touched.`
      : `Recalculate pass/fail for all students in ${year} from year-end marks.`,
    group?.missingMarks
      ? `${s(group.missingMarks, 'student')} still ${group.missingMarks === 1 ? 'has' : 'have'} no year-end mark in some subject — missing marks count as 0. Finish entering marks first, or generate now: results update automatically as marks come in.`
      : null,
    // Only the rules of the classes being generated.
    `Allowed failed subjects by class — ${passRulesSummary(
      group ? rules.filter((r) => group.classes.includes(r.class)) : rules,
    )}.`,
    'Manual pass/fail overrides are kept.',
  ]
    .filter(Boolean)
    .join('\n\n');

const classList = (classes: readonly number[]) =>
  `class${classes.length === 1 ? '' : 'es'} ${classes.join(', ')}`;

/** Classes sharing one year-end exam: generated, refreshed and locked together. */
export interface ResultGroup {
  examId: number;
  examName: string;
  resultDate: string;
  locked: boolean;
  classes: number[];
  /** Every class generated / at least one. */
  generated: boolean;
  partly: boolean;
  outdated: number;
  missingMarks: number;
}

/** Saved results catching up with marks/rules (the server refreshes these automatically). */
export const isRefreshing = (c: ResultClass) => c.generated && !c.locked && c.outdated > 0;

export function resultGroups(stats: PromotionStats | undefined): ResultGroup[] {
  const groups = new Map<number, ResultGroup>();
  for (const c of stats?.result_classes ?? []) {
    const g = groups.get(c.exam_id) ?? {
      examId: c.exam_id,
      examName: c.exam_name,
      resultDate: c.result_date,
      locked: c.locked,
      classes: [],
      generated: true,
      partly: false,
      outdated: 0,
      missingMarks: 0,
    };
    g.classes.push(c.class);
    g.generated &&= c.generated;
    g.partly ||= c.generated;
    g.outdated += c.generated ? c.outdated : 0;
    g.missingMarks += c.missing_marks;
    groups.set(c.exam_id, g);
  }
  return [...groups.values()];
}

/** Generated, or nothing to generate: every student of the class is withheld. */
const hasResults = (c: ResultClass) => c.generated || c.students === 0;

/** Why `classesReady` is false, in words (null when ready or there are no classes). */
export function notReadyReason(
  stats: PromotionStats | undefined,
  classes?: readonly number[],
): string | null {
  const rows = (stats?.result_classes ?? []).filter((c) => !classes || classes.includes(c.class));
  const missing = rows.filter((c) => !hasResults(c)).map((c) => c.class);
  if (missing.length) {
    return `${classList(missing)} not generated yet. Generate in step 1, or filter to generated classes.`;
  }
  const updating = rows.filter(isRefreshing);
  if (updating.length) {
    const n = updating.reduce((sum, c) => sum + c.outdated, 0);
    return `Waiting for ${s(n, 'result')} to update in ${classList(updating.map((c) => c.class))}. This takes a few seconds.`;
  }
  return null;
}

/** What a pass-rule change does to one class right now (pass rules dialog). */
export function ruleEffect(c: ResultClass): string {
  if (!c.generated) return 'Not generated yet · the rule applies when you generate';
  if (c.locked) return `Final (${c.result_date} passed) · will not change, generate again to apply`;
  return c.outdated
    ? `Updating ${s(c.outdated, 'result')}…`
    : 'Up to date · recalculates automatically on save';
}

/** Toast after saving rules: which classes recalculate by themselves and which do not. */
export function rulesSavedText(stats: PromotionStats | undefined): string {
  const rows = stats?.result_classes ?? [];
  const list = (f: (c: ResultClass) => boolean) => classList(rows.filter(f).map((c) => c.class));
  const open = rows.some((c) => c.generated && !c.locked);
  const locked = rows.some((c) => c.generated && c.locked);
  const fresh = rows.some((c) => !c.generated);
  return [
    'Pass rules saved.',
    open
      ? `${list((c) => c.generated && !c.locked)} will recalculate automatically in a few seconds.`
      : null,
    locked ? `${list((c) => c.generated && c.locked)} are final and keep their results.` : null,
    fresh ? `${list((c) => !c.generated)}: applied when you generate.` : null,
  ]
    .filter(Boolean)
    .join(' ');
}

/** One-line state of a group, for step 1. */
export function groupStatus(g: ResultGroup): string {
  const date = `result date ${g.resultDate}`;
  if (!g.partly)
    return g.missingMarks
      ? `Not generated · ${s(g.missingMarks, 'student')} missing marks · ${date}`
      : `Not generated · ${date}`;
  if (!g.generated) return `Partly generated · ${date}`;
  if (g.locked)
    return g.outdated
      ? `Final (${date} passed) · ${s(g.outdated, 'result')} differ from marks — generate again to apply`
      : `Final · ${date} passed`;
  return g.outdated
    ? `Updating ${s(g.outdated, 'result')} automatically…`
    : `Up to date · updates automatically until ${date}`;
}

/**
 * The given classes (all with a year-end exam when omitted) are generated and not catching up.
 * Classes with no students enrolled are not listed, so they never block.
 */
export function classesReady(stats: PromotionStats | undefined, classes?: readonly number[]) {
  const rows = (stats?.result_classes ?? []).filter((c) => !classes || classes.includes(c.class));
  return rows.length > 0 && rows.every((c) => hasResults(c) && !isRefreshing(c));
}

/** "Class Six, Class Eight" (default names). */
export const classesText = (classes: readonly number[]) =>
  classes.map((c) => classSectionLabel(c)).join(', ');

export interface Messages {
  success: string;
  errors: string[];
}

export function generateMessages(o: GenerateResultsOutcome): Messages {
  const errors: string[] = [];
  if (o.missingYearEnd.length)
    errors.push(`Skipped ${classesText(o.missingYearEnd)}: no year-end exam`);
  if (o.missingPrevious.length)
    errors.push(`Skipped ${classesText(o.missingPrevious)}: no exam before the year-end exam`);
  return {
    success:
      o.passed !== null && o.failed !== null
        ? `Pass/fail updated: ${o.passed} passed, ${o.failed} failed`
        : 'Pass/fail status generated',
    errors,
  };
}

export function promoteMessages(r: {
  promoted: number | null;
  awaitingRoll: number;
  skipped: number;
  newYear: number;
}): Messages {
  const errors: string[] = [];
  if (r.awaitingRoll)
    errors.push(`${r.awaitingRoll} failed entry-class students wait for "Give rolls"`);
  if (r.skipped) errors.push(`${r.skipped} skipped (status not Passed/Failed)`);
  return {
    success:
      r.promoted !== null
        ? `Promotion complete: ${r.promoted} students → ${r.newYear}`
        : 'Promotion completed',
    errors,
  };
}

export const graduateMessage = (r: { graduated: number | null; held: number }) =>
  r.graduated !== null
    ? `Graduation complete: ${r.graduated} passed, ${r.held} held`
    : 'Graduation complete';

/** "Give rolls": failed entry-class students get their next-year place, after the admissions. */
export const giveRollsConfirm = (n: number, entryName: string, year: number) => ({
  title: `Give ${year + 1} rolls to ${s(n, 'failed student')}?`,
  message: `Have you imported all ${year + 1} ${entryName} admissions? If not, cancel and import them first.

${n === 1 ? 'This student' : 'These students'} failed ${entryName} in ${year} and will repeat it in ${year + 1}. Each one is added to ${entryName} for ${year + 1}, in merit order, with the next roll after the students already in that section. Nobody else's roll changes.

If you do this too early, they take the first rolls, and new students whose roll is already taken are moved to the end of the section.`,
  confirmLabel: 'Give rolls',
});

/** "Retain failed": final-class students still Failed get a next-year place in the same class. */
export const retainFinalConfirm = (n: number, finalName: string, year: number) => ({
  title: `Retain ${s(n, 'failed student')} in ${finalName}?`,
  message: `Have you finished passing students by hand? If not, cancel and do that first.

${n === 1 ? 'This student' : 'These students'} failed ${finalName} in ${year} and will repeat it in ${year + 1}. Each one is added to ${finalName} for ${year + 1}, in merit order, with the next roll after the students already in that section. Nobody else's roll changes.`,
  confirmLabel: 'Retain failed',
});

export const holdConfirm = (name: string, held: boolean, year: number) =>
  held
    ? {
        title: 'Release result?',
        message: `${name}'s result is generated now and ranked after everyone already released, so no earlier merit position moves.

If promotion for ${year + 1} already ran, they are added at the end of their next class right away; nobody else moves.`,
        confirmLabel: 'Release',
      }
    : {
        title: 'Hold result?',
        message: `${name}'s status goes back to Pending and they are not ranked, promoted or graduated until released.

If promotion for ${year + 1} already ran, their ${year + 1} class row is removed (refused if it already has marks).`,
        confirmLabel: 'Hold',
      };

/** "Use calculated result?" confirm for a student whose status was set by hand. */
/** What was changed by hand, as short labels ("Set Passed", "Held", "Released late"). */
export const changeLabels = (
  c: Pick<ChangedResult, 'manual' | 'held' | 'late_release' | 'status'>,
) =>
  [
    c.manual && !c.held ? `Set ${c.status}` : null,
    c.held ? 'Held' : null,
    c.late_release ? 'Released late' : null,
  ].filter((x): x is string => x !== null);

export const resetConfirm = (c: ChangedResult, year: number) => ({
  title: `Reset ${c.name} to normal?`,
  message: `Clears: ${changeLabels(c).join(', ')}. ${c.name} is then treated like every other student: pass/fail and rank come from marks again, and the class's ranks are recalculated if its results are already generated.

If promotion for ${year + 1} already ran and the result changes, they are moved to the end of their next class; nobody else moves.`,
});

export const skippedText = (n: number) =>
  `${s(n, 'student')} skipped: status is not Passed or Failed. Generate results or set their status first.`;

/** The web keeps the last 5 sessions. */
export const promotionYears = (current: number) => Array.from({ length: 5 }, (_, i) => current - i);

const placeLabel = (p: Placement) =>
  p.new_class === null ? 'its next class' : classSectionLabel(p.new_class, p.new_section);

/** One line for confirms/toasts: where a changed result puts the student next year; null = nothing changes. */
export function placementText(p: Placement, nextYear: number): string | null {
  switch (p.action) {
    case 'remove':
      return `${p.name}'s ${nextYear} class row will be removed (not promoted).`;
    case 'graduate':
      return `${p.name} will be graduated and their ${nextYear} ${p.new_class === null ? 'final-class' : classSectionLabel(p.new_class)} row removed.`;
    case 'move':
      return p.new_roll == null
        ? `${p.name} will stay in ${placeLabel(p)} for ${nextYear} without a roll until you use Give rolls.`
        : `${p.name} will move to ${placeLabel(p)}, roll ${p.new_roll} for ${nextYear} (end of the section; nobody else moves).`;
    default:
      return null;
  }
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** "4 Oct 2026, 10:30 · by Admin", or "date not recorded" for runs from before runs were stored. */
export const runText = (run: RunInfo | null) =>
  run ? `${when(run.ran_at)}${run.ran_by ? ` · by ${run.ran_by}` : ''}` : 'date not recorded';

export interface CorrectionOption {
  key: CorrectionKey;
  title: string;
  /** What happens, from the dry run. */
  effect: (p: CorrectionsPreview) => string;
  /** Next-year rows with marks that block this option. */
  blocked?: (p: CorrectionsPreview) => number;
  unavailable: string;
}

export const CORRECTION_OPTIONS: readonly CorrectionOption[] = [
  {
    key: 'reset_promotion',
    title: 'Reset promotion',
    effect: (p) =>
      `Removes ${p.reset_promotion.rows} ${p.newYear} class place(s) created by promoting ${p.year}. New admissions stay. The page goes back to "Not promoted yet" — then Review & promote again for a fresh placement.`,
    blocked: (p) => p.reset_promotion.with_marks,
    unavailable: 'Not promoted yet.',
  },
  {
    key: 'undo_graduation',
    title: 'Undo graduation',
    effect: (p) =>
      `${p.undo_graduation.graduated} alumni become active students of the final class (Passed) again, and ${p.undo_graduation.rows} retained final-class place(s) in ${p.newYear} are removed.`,
    blocked: (p) => p.undo_graduation.with_marks,
    unavailable: 'The final class is not graduated.',
  },
  {
    key: 'clear_manual',
    title: 'Clear manual pass/fail',
    effect: (p) =>
      `${p.clear_manual.students} student(s) set by hand get their result from marks again. If promotion stays, anyone whose result changes is moved next year.`,
    unavailable: 'No manual pass/fail set.',
  },
  {
    key: 'reset_release_batches',
    title: 'Rank late-released results by GPA and marks',
    effect: (p) =>
      `${p.reset_release_batches.students} late-released result(s) rank among on-time results by GPA and marks. Published positions can change.`,
    unavailable: 'No late-released results.',
  },
];

/** Total next-year rows with marks across the chosen options (> 0 blocks Apply). */
export const blockedCount = (
  p: CorrectionsPreview,
  chosen: Partial<Record<CorrectionKey, boolean>>,
) => CORRECTION_OPTIONS.reduce((n, o) => n + (chosen[o.key] ? (o.blocked?.(p) ?? 0) : 0), 0);

/** Toast lines: the headline first, then what each chosen option did. */
export function correctionsMessages(
  r: CorrectionsResult,
  options: Partial<Record<CorrectionKey, boolean>>,
): string[] {
  const lines = [
    options.reset_promotion &&
      `Promotion reset: ${s(r.promotion_rows_removed, 'next-year place')} removed. Run Review & promote when ready.`,
    options.undo_graduation &&
      `Graduation undone: ${s(r.graduation_undone, 'student')} active again, ${s(r.graduation_rows_removed, 'final-class place')} removed.`,
    options.clear_manual &&
      `${s(r.manual_cleared, 'manual pass/fail', 'manual pass/fail')} cleared.`,
    options.reset_release_batches &&
      `${s(r.batches_reset, 'late result')} now rank by GPA and marks.`,
    r.regenerated && 'Pass/fail and positions recalculated from marks.',
    r.placements.length > 0 &&
      `${s(r.placements.length, 'student')} moved next year because the result changed.`,
  ].filter((x): x is string => typeof x === 'string');
  return ['Corrections applied.', ...lines];
}

// ---- Redesigned page (mockup "Year-end promotion") ----

export type StepTone = 'Done' | 'Ready' | 'Waiting' | 'Needs exam';
export type ResultChipKey = 'all' | 'Passed' | 'Failed' | 'Pending' | 'Held' | 'Changed';

/** Filter chips over the students table, counted for the whole session (still at school). */
export function resultChips(stats: PromotionStats | undefined) {
  const p = stats?.promotion;
  const g = stats?.graduation;
  const sum = (k: 'passed' | 'failed' | 'pending' | 'total' | 'graduated') =>
    (p?.[k] ?? 0) + (g?.[k] ?? 0);
  const changed = stats?.changed ?? [];
  const chips: { key: ResultChipKey; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: sum('total') - sum('graduated') },
    { key: 'Passed', label: 'Passed', count: sum('passed') },
    { key: 'Failed', label: 'Failed', count: sum('failed') },
    { key: 'Pending', label: 'Pending', count: sum('pending') },
    { key: 'Held', label: 'Held', count: changed.filter((c) => c.held).length },
    { key: 'Changed', label: 'Changed by hand', count: changed.length },
  ];
  return chips;
}

/** Under the title: "Session 2026 · 643 students · results ready, not promoted yet". */
export function pageSubtitle(
  stats: PromotionStats | undefined,
  year: number,
  classes?: string,
): string {
  if (!stats) return `Session ${year}`;
  const st = stepState(stats);
  const n = stats.promotion.total + stats.graduation.total;
  const where = !st.passFailGenerated
    ? 'pass/fail not generated yet'
    : !st.promoted
      ? 'results ready, not promoted yet'
      : !st.finalDone
        ? `promoted to ${year + 1} · ${finalLabel(stats)} not graduated yet`
        : `promoted to ${year + 1} and graduated`;
  return `Session ${year} · ${s(n, 'student')}${classes ? ` in ${classes}` : ''} · ${where}`;
}

/** Step 2's count line, before and after promotion. */
export function promoteLine(stats: PromotionStats | undefined, short = false): string {
  const p = stats?.promotion;
  if (!p) return 'Loading…';
  if (stats.promoted)
    return `Promoted ${runText(stats.promotion_run)} · ${p.passed} moved up · ${p.failed} stay`;
  return short
    ? `${p.passed} move up · ${p.failed} stay · ${p.pending} left out`
    : `${p.passed} move up · ${p.failed} stay in class · ${p.pending} left out (held or no result)`;
}

/** Step 3's count line. */
export function graduateLine(stats: PromotionStats | undefined, batch: number): string {
  const g = stats?.graduation;
  if (!g) return 'Loading…';
  if (g.total === 0) return `No active ${finalLabel(stats)} students this session.`;
  if (stats.graduated || g.graduated > 0)
    return `Graduated ${runText(stats.graduation_run)} · ${g.graduated} graduated · ${g.failed} failed are held`;
  return `${g.passed} passed get SSC batch ${batch} · ${g.failed} failed are held`;
}

export interface ClassMove {
  from: number;
  to: number;
  up: number;
  /** "A 63 · B 63" (or groups' sections as the plan has them). */
  sections: string;
  stay: number;
  /** "1 held · 1 no result" */
  leftOut: string;
  /** Failed entry-class students with no roll until admissions are imported. */
  waitRoll: number;
}

/** The confirm dialog's per-class table, from the existing dry run. */
export function planByClass(plan: PromotionPlan): ClassMove[] {
  const classes = [
    ...new Set([
      ...plan.students.map((r) => r.class),
      ...plan.skipped_students.map((r) => r.class),
    ]),
  ].sort((a, b) => a - b);
  return classes.map((c) => {
    const rows = plan.students.filter((r) => r.class === c);
    const up = rows.filter((r) => r.new_class > r.class);
    const stay = rows.filter((r) => r.new_class <= r.class);
    const secs = new Map<string, number>();
    for (const r of up) secs.set(r.new_section || '—', (secs.get(r.new_section || '—') ?? 0) + 1);
    const skipped = plan.skipped_students.filter((r) => r.class === c);
    const held = skipped.filter((r) => r.reason === 'held').length;
    const none = skipped.length - held;
    return {
      from: c,
      to: up[0]?.new_class ?? c + 1,
      up: up.length,
      sections: [...secs.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, n]) => `${k} ${n}`)
        .join(' · '),
      stay: stay.length,
      leftOut: [held ? `${held} held` : '', none ? `${none} no result` : '']
        .filter(Boolean)
        .join(' · '),
      waitRoll: stay.filter((r) => r.new_roll === null).length,
    };
  });
}
