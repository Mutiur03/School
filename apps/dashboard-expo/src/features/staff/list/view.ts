/** What the staff list screens get from StaffScreen: the data, the text and the handlers. */
import { Plus } from '@/components/ui/icons';
import type { StaffRow } from '@/lib/api';
import type { StaffListItem, StaffShow } from '../model';
import type { StaffActionId } from './parts';

export type StaffListState = 'loading' | 'error' | 'empty' | 'nomatch' | 'list';

export interface StaffView {
  query: string;
  setQuery: (q: string) => void;
  clearSearch: () => void;
  show: StaffShow;
  setShow: (s: StaffShow) => void;
  counts: Record<StaffShow, number>;
  /** Designations picked in the filter (empty = all). */
  designations: string[];
  setDesignations: (d: string[]) => void;
  designationCounts: readonly { value: string; count: number }[];
  /** Back to everyone: All chip, any designation, no search. */
  showAll: () => void;
  narrowed: boolean;
  list: readonly StaffRow[];
  items: StaffListItem[];
  headerIndices: number[];
  subtitle: string;
  state: StaffListState;
  noMatch: { title: string; text: string };
  retry: () => void;
  refresh: () => void;
  refreshing: boolean;
  viewing: StaffRow | null;
  open: (s: StaffRow) => void;
  close: () => void;
  onAdd: () => void;
  onAction: (id: StaffActionId, s: StaffRow) => void;
}

/** Buttons under the empty / no-match / error message. */
export function stateButtons(v: StaffView) {
  if (v.state === 'error')
    return [{ label: 'Try again', onPress: v.retry, primary: true, testID: 'staff-retry' }];
  if (v.state === 'empty')
    return [
      {
        label: 'Add staff',
        onPress: v.onAdd,
        primary: true,
        icon: Plus,
        testID: 'staff-empty-add',
      },
    ];
  const b = [];
  if (v.query.trim())
    b.push({ label: 'Clear search', onPress: v.clearSearch, testID: 'staff-clear-search' });
  if (v.show !== 'all' || v.designations.length)
    b.push({ label: 'Show all staff', onPress: v.showAll, testID: 'staff-show-all' });
  return b;
}

export function stateText(v: StaffView) {
  if (v.state === 'error')
    return {
      title: 'Couldn’t load staff',
      text: 'No connection to the school server. Check the internet and try again.',
    };
  if (v.state === 'empty')
    return {
      title: 'No staff added yet',
      text: 'Add office, library, lab and other non-teaching staff. They also show on the school website.',
    };
  return v.noMatch;
}
