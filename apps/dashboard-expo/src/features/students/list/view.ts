/** What the student list screens (phone and wide) get from StudentsScreen. */
import type { ReactNode } from 'react';
import type { StudentListMeta, StudentRow } from '@/lib/api';
import type { FilterChoices } from './FilterControls';
import type { ListFilters } from './model';
import type { DetailTab, StudentAction } from './StudentDetails';

export type ListState = 'loading' | 'error' | 'empty' | 'nomatch' | 'list';

export type Paging =
  | {
      kind: 'infinite';
      loadMore: () => void;
      hasMore: boolean;
      loadingMore: boolean;
      foot: string;
      pageText: string;
    }
  | {
      kind: 'paged';
      page: number;
      totalPages: number;
      limit: number;
      setLimit: (n: number) => void;
      setPage: (p: number) => void;
      pageText: string;
      busy: boolean;
    };

export interface StudentsView {
  readOnly: boolean;
  year: number;
  setYear: (y: number) => void;
  years: { year: number; hint: string }[];
  query: string;
  setQuery: (q: string) => void;

  cls: number | null;
  section: string | null;
  pickClass: (cls: number | null) => void;
  pickSection: (section: string | null) => void;
  classes: { value: number; label: string; count: number }[];
  /** Sections of the chosen class (none for a class without sections). */
  sections: { value: string; count: number }[];
  /** A teacher's own classes this year, shown first in the class row (empty for admins). */
  mine: { key: string; label: string; count: number; on: boolean; pick: () => void }[];
  allCount: number;
  /** "Class Nine A" or "Class Nine" for the chosen class, else null. */
  where: string | null;
  /** Admin, senior class chosen: "Nine A" for "Set 4th subject for Nine A". */
  fourthTool: string | null;
  onFourthTool: () => void;

  filters: ListFilters;
  setFilters: (f: ListFilters) => void;
  clearFilters: () => void;
  nFilters: number;
  choices: FilterChoices;
  /** Matching students under the current filters (for "Show N students"). */
  matching: number | null;

  line: { strong: string; rest: string } | null;
  subtitle: string;
  state: ListState;
  retry: () => void;
  refreshing: boolean;
  refresh: () => void;
  noMatch: { title: string; text: string; hasQuery: boolean; canWiden: boolean };
  clearSearch: () => void;
  searchAllClasses: () => void;

  rows: StudentRow[];
  grouped: boolean;
  groupCounts: StudentListMeta['groupCounts'];
  paging: Paging;
  subjectName: (id: number) => string | null;

  selection: {
    ids: ReadonlySet<number>;
    all: boolean;
    count: number;
    /** Every matching student (for "Select all N"). */
    total: number;
    toggle: (id: number) => void;
    selectAll: () => void;
    clear: () => void;
    busy: boolean;
    onPasswords: () => void;
    onDelete: () => void;
  };

  viewing: StudentRow | null;
  openStudent: (s: StudentRow) => void;
  closeStudent: () => void;
  tab: DetailTab;
  setTab: (t: DetailTab) => void;
  /** The admin's 4th subject picker for the student (senior classes), shown in the facts. */
  fourthEditor: (s: StudentRow) => ReactNode;
  onEdit: (s: StudentRow) => void;
  onAction: (id: StudentAction['id'], s: StudentRow) => void;
  actionBusy: boolean;

  onAdd: () => void;
  onImport: () => void;
  onTemplate: () => void;
  onBulkFourth: () => void;
}
