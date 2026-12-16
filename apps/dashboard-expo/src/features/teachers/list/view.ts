/** What the teacher list screens get from TeachersScreen: the data, the text and the handlers. */
import type { TeacherFilters, TeacherItem, TeacherShow, showCounts, noMatchText } from '../model';
import type { TeacherActionId } from './TeacherDetails';

export type TeacherListState = 'loading' | 'error' | 'empty' | 'nomatch' | 'list';

export interface TeachersView {
  year: number;
  query: string;
  setQuery: (q: string) => void;
  clearSearch: () => void;
  show: TeacherShow;
  setShow: (s: TeacherShow) => void;
  counts: ReturnType<typeof showCounts>;
  filters: TeacherFilters;
  setFilters: (f: TeacherFilters) => void;
  clearFilters: () => void;
  nFilters: number;
  designations: readonly { value: string; count: number }[];
  /** The teachers shown, in order. */
  list: readonly TeacherItem[];
  grouped: boolean;
  line: { strong: string; rest: string };
  subtitle: string;
  foot: string;
  /** Class teachers with no signature, and whether the amber card shows. */
  attention: { count: number; visible: boolean };
  state: TeacherListState;
  retry: () => void;
  refresh: () => void;
  refreshing: boolean;
  noMatch: ReturnType<typeof noMatchText>;
  /** Back to every teacher: All chip, any designation. */
  showAll: () => void;
  viewing: TeacherItem | null;
  openTeacher: (i: TeacherItem) => void;
  closeTeacher: () => void;
  onEdit: (i: TeacherItem) => void;
  onAction: (id: TeacherActionId, i: TeacherItem) => void;
  onAdd: () => void;
  onImport: () => void;
  onTemplate: () => void;
  onClassTeachers: () => void;
  selection: {
    ids: ReadonlySet<number>;
    count: number;
    /** Teachers shown, which "Select all" ticks. */
    total: number;
    allOn: boolean;
    toggle: (id: number) => void;
    selectAll: () => void;
    clear: () => void;
    busy: boolean;
    onPasswords: () => void;
  };
}
