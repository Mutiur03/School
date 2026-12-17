/** Subjects list filters (dashboard/src/pages/Admin/NewSubject.tsx column filters). */
import { orderSubjects, type Subject, type SubjectType } from '@/lib/api/subjects';

export interface SubjectFilters {
  q: string;
  /** Empty = all. 'General' matches subjects with no group. */
  groups: readonly string[];
  types: readonly SubjectType[];
}

export const subjectsFiltered = (f: SubjectFilters) =>
  f.q.trim() !== '' || f.groups.length > 0 || f.types.length > 0;

export function filterSubjects(list: readonly Subject[], f: SubjectFilters): Subject[] {
  const needle = f.q.trim().toLowerCase();
  return list.filter(
    (s) =>
      (!needle || s.name.toLowerCase().includes(needle)) &&
      (!f.groups.length || f.groups.includes(s.group || 'General')) &&
      (!f.types.length || f.types.includes(s.subject_type)),
  );
}

/** The CQ / MCQ / Practical rows of the details popup (all three, as on the web). */
export const markParts = (s: Subject) => [
  { label: 'CQ', mark: s.cq_mark, pass: s.cq_pass_mark },
  { label: 'MCQ', mark: s.mcq_mark, pass: s.mcq_pass_mark },
  { label: 'Practical', mark: s.practical_mark, pass: s.practical_pass_mark },
];

// ---- Subjects page (mockup "Subjects") ----

/** The subjects a student is marked on: main and single subjects, not papers. */
const isTop = (s: Subject) => s.subject_type !== 'paper';

export interface SubjectNode {
  s: Subject;
  /** Papers of a main subject, in marksheet order. */
  papers: Subject[];
}

/** One class's subjects in marksheet order, each main subject with its papers under it. */
export function classTree(list: readonly Subject[], cls: number): SubjectNode[] {
  const ordered = orderSubjects(list.filter((s) => s.class === cls));
  const out: SubjectNode[] = [];
  for (const s of ordered) {
    const parent = s.subject_type === 'paper' ? out.find((n) => n.s.id === s.parent_id) : null;
    if (parent) parent.papers.push(s);
    else out.push({ s, papers: [] });
  }
  return out;
}

/** With a group picked: subjects for everyone plus that group's. Papers follow their main. */
export function treeForGroup(tree: readonly SubjectNode[], group: string | null): SubjectNode[] {
  return group ? tree.filter((n) => !n.s.group || n.s.group === group) : [...tree];
}

/** Search by name: a main subject shows when it or one of its papers matches. */
export function searchTree(tree: readonly SubjectNode[], q: string): SubjectNode[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [...tree];
  const hit = (s: Subject) => s.name.toLowerCase().includes(needle);
  return tree.filter((n) => hit(n.s) || n.papers.some(hit));
}

/** Subjects (not papers) per class for the class chips and column. */
export function classCounts(list: readonly Subject[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const s of list) if (isTop(s)) out.set(s.class, (out.get(s.class) ?? 0) + 1);
  return out;
}

const fmt = (n: number) => n.toLocaleString('en-US');
const subjectsWord = (n: number) => `${fmt(n)} ${n === 1 ? 'subject' : 'subjects'}`;

/** "CQ 50 · MCQ 25 · Practical 25", "2 papers, marks add up" or "Total marks only". */
export function partsText(s: Subject, papers = 0): string {
  if (s.subject_type === 'main')
    return `${fmt(papers)} ${papers === 1 ? 'paper' : 'papers'}, marks add up`;
  if (s.marking_scheme !== 'BREAKDOWN') return 'Total marks only';
  const parts = markParts(s).filter((p) => p.mark > 0);
  return parts.length ? parts.map((p) => `${p.label} ${p.mark}`).join(' · ') : 'Total marks only';
}

/** The line under the class heading. */
export function classSummary(
  tree: readonly SubjectNode[],
  withGroups: boolean,
  group: string | null,
): string {
  if (!tree.length) return 'No subjects yet';
  if (withGroups && !group) {
    const everyone = tree.filter((n) => !n.s.group).length;
    return `${fmt(everyone)} for everyone, ${fmt(tree.length - everyone)} by group · pick a group to see what one student sits`;
  }
  const shown = treeForGroup(tree, group);
  const marks = shown.reduce((sum, n) => sum + n.s.full_mark, 0);
  if (group) return `A ${group} student sits ${subjectsWord(shown.length)} for ${fmt(marks)} marks`;
  const papers = shown.reduce((sum, n) => sum + n.papers.length, 0);
  return `Every student sits ${subjectsWord(shown.length)} for ${fmt(marks)} marks${papers ? ` · ${fmt(papers)} ${papers === 1 ? 'paper' : 'papers'}` : ''}`;
}

/** Next free marksheet place: among the class's subjects, or under one main subject. */
export function nextPriority(
  list: readonly Subject[],
  cls: number,
  parentId: number | null = null,
): number {
  const siblings = list.filter((s) =>
    parentId == null ? s.class === cls && isTop(s) : s.parent_id === parentId,
  );
  return siblings.length ? Math.max(...siblings.map((s) => s.priority)) + 1 : 1;
}

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

/** "Bangla 2nd paper" for the next paper of Bangla. */
export function paperName(main: Subject, papers: number): string {
  return `${main.name} ${ORDINAL[papers] ?? `${papers + 1}th`} paper`;
}

/** The note in the subject sheet. */
export function subjectNote(s: Subject, parentName: string | null): string {
  if (s.subject_type === 'main')
    return 'Full and pass marks add up from its papers. Marks are entered for each paper.';
  if (s.subject_type === 'paper')
    return `Paper of ${parentName ?? 'a subject'}. Place ${s.priority} under it on the marksheet.`;
  return [
    s.marking_scheme === 'BREAKDOWN'
      ? 'A student must pass every part.'
      : 'Teachers enter one total mark.',
    s.assessment_type === 'continuous' ? 'Assessed through the year, not by a written exam.' : null,
    `Place ${s.priority} on the marksheet.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** The year-header line: "2026 · 42 subjects in 9 classes". */
export function yearSubtitle(
  year: number,
  list: readonly Subject[],
  loading: boolean,
  failed = false,
): string {
  if (loading) return 'Loading…';
  if (failed) return String(year);
  const tops = list.filter(isTop);
  if (!tops.length) return `${year} · no subjects yet`;
  const classes = new Set(tops.map((s) => s.class)).size;
  return `${year} · ${subjectsWord(tops.length)} in ${fmt(classes)} ${classes === 1 ? 'class' : 'classes'}`;
}
