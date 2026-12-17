import type { Subject } from '@/lib/api';
import type { SubjectNode } from '../model';

export interface ClassOption {
  value: number;
  label: string;
  /** Subjects (not papers) of the class in the chosen year. */
  count: number;
}

/** Everything the phone and wide layouts read and do. */
export interface SubjectsView {
  year: number;
  years: readonly number[];
  setYear: (y: number) => void;
  subtitle: string;
  state: 'loading' | 'error' | 'emptyYear' | 'list';
  retry: () => void;
  previousYear: number | null;
  classes: readonly ClassOption[];
  cls: number | null;
  setCls: (c: number) => void;
  classLabel: string;
  withGroups: boolean;
  group: string | null;
  setGroup: (g: string | null) => void;
  query: string;
  setQuery: (q: string) => void;
  /** The class's subjects after the group and search filters. */
  tree: readonly SubjectNode[];
  /** The class has subjects (before filters). */
  hasSubjects: boolean;
  summary: string;
  viewing: Subject | null;
  openSubject: (s: Subject) => void;
  closeSubject: () => void;
  papersOf: (id: number) => Subject[];
  parentName: (s: Subject) => string | null;
  onAdd: () => void;
  onAddPaper: (main: Subject) => void;
  onEdit: (s: Subject) => void;
  onDelete: (s: Subject) => void;
  onCopy: () => void;
  onImport: () => void;
  onTemplate: () => void;
}

export const GROUP_CHIPS = ['Science', 'Humanities', 'Commerce'] as const;
