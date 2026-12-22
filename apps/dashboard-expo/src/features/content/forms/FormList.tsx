/**
 * The list both the admission forms and the registrations use: status chips with counts, a class
 * or section filter and search over a table with a pager. Laptops show every column, tablets drop
 * the ones marked `lap`, phones show rows with a tick or a "Not confirmed" pill.
 */
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Ellipsis,
  Eye,
  RefreshCw,
  Search,
  TriangleAlert,
} from '@/components/ui/icons';
import { ScrollView } from '@/components/ui/ScrollView';
import { Skeleton } from '@/components/ui/states';
import { nextSort, type TableSort } from '@/components/ui/table-sort';
import { Text } from '@/components/ui/Text';
import { ListRow, TableHead, TableRow, TwoLine, type Col } from '@/features/finance/kit';
import { Card, FilterChips, StateMessage } from '@/features/platform/kit';
import { useBreakpoint, useMinWidth } from '@/hooks/useBreakpoint';
import type { Counts, StatusFilter } from './model';
import {
  ActionMenu,
  ConfirmPill,
  FormPhoto,
  IconButton,
  Pager,
  SearchField,
  type ActionItem,
} from './parts';

export interface FormRow {
  id: string;
  name: string;
  nameBn: string | null;
  photo: string | null;
  confirmed: boolean;
  /** "20 Dec". */
  saved: string;
  /** Phones: the line under the name. */
  sub: string;
  /** Text of each column of `cols`. */
  cells: readonly string[];
}

export interface FormCol {
  label: string;
  /** Share of the width on laptops, and on tablets (0 = laptops only). */
  w: number;
  tab: number;
  sortKey?: string;
}

/** Shares of the columns every list has: student, status, saved, actions. */
export interface FormWidths {
  student: [number, number];
  status: [number, number];
  saved: number;
  actions: [number, number];
}

export type ListState = 'loading' | 'error' | 'empty' | 'nomatch' | 'list';

export function FormList({
  testID,
  noun,
  cols,
  widths,
  rows,
  state,
  empty,
  onRetry,
  onClear,
  status,
  onStatus,
  counts,
  search,
  onSearch,
  searchPlaceholder,
  searchWidth,
  searchTestID,
  filter,
  phoneTools,
  sort,
  onSort,
  pager,
  onOpen,
  menu,
}: {
  testID: string;
  /** "form" or "registration". */
  noun: string;
  cols: readonly FormCol[];
  widths: FormWidths;
  rows: readonly FormRow[];
  state: ListState;
  /** Shown when the year has none. */
  empty: ReactNode;
  onRetry: () => void;
  onClear: () => void;
  status: StatusFilter;
  onStatus: (s: StatusFilter) => void;
  counts: Counts | undefined;
  search: string;
  onSearch: (v: string) => void;
  searchPlaceholder: string;
  /** Laptops: the search field's width. */
  searchWidth: number;
  searchTestID: string;
  /** Class or section select. */
  filter: ReactNode;
  /** Phones: the row above the search (year, filter, download). */
  phoneTools: ReactNode;
  sort: TableSort | null;
  onSort: (next: TableSort | null) => void;
  pager: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    busy: boolean;
    onPage: (p: number) => void;
  };
  onOpen: (id: string) => void;
  menu: (row: FormRow) => ActionItem[];
}) {
  const phone = useBreakpoint() === 'mobile';
  const laptop = useMinWidth('lg');
  const k = laptop ? 0 : 1;
  const shown = cols.flatMap((c, i) => (laptop || c.tab ? [{ c, i }] : []));
  const tableCols: (Col & { sortKey?: string })[] = [
    { label: 'Student', w: widths.student[k], sortKey: 'name' },
    ...shown.map(({ c }) => ({ label: c.label, w: laptop ? c.w : c.tab, sortKey: c.sortKey })),
    { label: 'Status', w: widths.status[k], sortKey: 'status' },
    ...(laptop ? [{ label: 'Saved', w: widths.saved, sortKey: 'date' }] : []),
    { label: '', w: widths.actions[k], right: true },
  ];

  const searchField = (
    <SearchField
      value={search}
      onChange={onSearch}
      placeholder={searchPlaceholder}
      label={`Search ${noun}s`}
      testID={searchTestID}
    />
  );
  const chips = (
    <FilterChips
      testID={`${testID}-status`}
      value={status}
      onChange={onStatus}
      items={[
        { id: 'all', label: 'All', count: counts && counts.approved + counts.pending },
        { id: 'approved', label: 'Confirmed', count: counts?.approved },
        { id: 'pending', label: 'Not confirmed', count: counts?.pending },
      ]}
    />
  );

  const message =
    state === 'error' ? (
      <View testID="error-state" accessibilityRole="alert">
        <StateMessage
          icon={TriangleAlert}
          title={`Couldn’t load the ${noun}s`}
          text="Check your internet, then try again. Nothing is lost."
          action={<Button icon={RefreshCw} label="Try again" onPress={onRetry} />}
        />
      </View>
    ) : state === 'nomatch' ? (
      <StateMessage
        testID="empty-state"
        icon={Search}
        title={`No ${noun} matches`}
        text="Try another name or clear the search and filters."
        action={<Button variant="outline" label="Clear filters" onPress={onClear} />}
      />
    ) : state === 'empty' ? (
      empty
    ) : null;

  const more = (r: FormRow, size: number) => (
    <ActionMenu
      title={r.name}
      items={menu(r)}
      trigger={(open) => (
        <IconButton
          icon={Ellipsis}
          size={size}
          label={`More actions for ${r.name}`}
          onPress={open}
          testID={`${testID}-more`}
        />
      )}
    />
  );

  if (phone) {
    return (
      <View className="gap-4">
        <View className="flex-row gap-2">{phoneTools}</View>
        {state === 'empty' ? null : (
          <>
            {searchField}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4">
              <View className="px-4">{chips}</View>
            </ScrollView>
          </>
        )}
        {message ? (
          <Card flush>{message}</Card>
        ) : (
          <Card flush testID={testID}>
            {state === 'loading'
              ? Array.from({ length: 6 }, (_, i) => (
                  <View
                    key={i}
                    className="min-h-[72px] flex-row items-center gap-3 border-b border-slate-100 px-4"
                  >
                    <Skeleton width={40} height={44} className="rounded-lg" />
                    <View className="gap-2">
                      <Skeleton width={140} height={14} />
                      <Skeleton width={100} height={12} />
                    </View>
                  </View>
                ))
              : rows.map((r, i) => (
                  <ListRow
                    key={r.id}
                    first={i === 0}
                    testID={`${testID}-card`}
                    lead={<FormPhoto photo={r.photo} width={40} />}
                    title={r.name}
                    sub={r.sub}
                    onPress={() => onOpen(r.id)}
                    right={
                      r.confirmed ? (
                        <View accessibilityLabel="Confirmed">
                          <Icon icon={Check} size={20} rawColor="#166534" />
                        </View>
                      ) : (
                        <ConfirmPill confirmed={false} />
                      )
                    }
                  />
                ))}
            {state === 'list' && pager.totalPages > 1 ? (
              <View className="border-t border-slate-200">
                <Pager {...pager} />
              </View>
            ) : null}
          </Card>
        )}
      </View>
    );
  }

  return (
    <View className="gap-6">
      {state === 'empty' ? null : laptop ? (
        <View className="flex-row items-center gap-3">
          {chips}
          <View className="flex-1" />
          {filter}
          <View style={{ width: searchWidth }}>{searchField}</View>
        </View>
      ) : (
        <View className="gap-4">
          {chips}
          <View className="flex-row items-center gap-3">
            <View style={{ flex: 1 }}>{searchField}</View>
            {filter}
          </View>
        </View>
      )}
      <Card flush testID={testID}>
        {message ?? (
          <>
            <TableHead
              cols={tableCols}
              header={(c, i) => {
                const key = tableCols[i]!.sortKey;
                return key ? (
                  <SortLabel
                    label={c.label}
                    order={sort?.key === key ? sort.order : null}
                    disabled={state === 'loading'}
                    onPress={() => onSort(nextSort(sort, key))}
                    testID={`${testID}-sort-${key}`}
                  />
                ) : undefined;
              }}
            />
            {state === 'loading'
              ? Array.from({ length: 6 }, (_, i) => (
                  <TableRow
                    key={i}
                    cols={tableCols}
                    height={60}
                    cells={tableCols.map((_, c) =>
                      c === 0 ? (
                        <View key={c} className="flex-row items-center gap-3">
                          <Skeleton width={36} height={40} className="rounded-lg" />
                          <Skeleton width={130} height={14} />
                        </View>
                      ) : (
                        <Skeleton key={c} width="60%" height={14} />
                      ),
                    )}
                  />
                ))
              : rows.map((r) => (
                  <TableRow
                    key={r.id}
                    cols={tableCols}
                    height={60}
                    testID={`${testID}-row`}
                    label={`Open ${r.name}`}
                    onPress={() => onOpen(r.id)}
                    cells={[
                      <View key="s" className="max-w-full flex-row items-center gap-3">
                        <FormPhoto photo={r.photo} />
                        <View className="min-w-0 shrink">
                          <TwoLine title={r.name} sub={r.nameBn ?? undefined} />
                        </View>
                      </View>,
                      ...shown.map(({ i }) => r.cells[i] || '–'),
                      <ConfirmPill key="c" confirmed={r.confirmed} />,
                      ...(laptop ? [r.saved] : []),
                      <View key="a" className="-mr-2 flex-row">
                        {laptop ? (
                          <IconButton
                            icon={Eye}
                            label={`View ${r.name}`}
                            onPress={() => onOpen(r.id)}
                          />
                        ) : null}
                        {more(r, laptop ? 40 : 44)}
                      </View>,
                    ]}
                  />
                ))}
            {state === 'list' ? (
              <View className="border-t border-slate-200">
                <Pager {...pager} />
              </View>
            ) : null}
          </>
        )}
      </Card>
    </View>
  );
}

/** A column heading that sorts: the arrow shows only on the sorted column. */
function SortLabel({
  label,
  order,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  order: 'asc' | 'desc' | null;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  const state = order === 'asc' ? 'ascending' : order === 'desc' ? 'descending' : 'not sorted';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${state}. Sort`}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      className="max-w-full flex-row items-center gap-1 self-start"
    >
      <Text
        weight="semibold"
        numberOfLines={1}
        className={
          order
            ? 'text-[12px] uppercase leading-4 tracking-[0.5px] text-slate-900'
            : 'text-[12px] uppercase leading-4 tracking-[0.5px] text-slate-500 hover:text-slate-900'
        }
      >
        {label}
      </Text>
      {order ? (
        <Icon icon={order === 'asc' ? ArrowUp : ArrowDown} size={12} rawColor="#0f172a" />
      ) : null}
    </Pressable>
  );
}
