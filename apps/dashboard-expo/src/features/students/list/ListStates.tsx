/** Loading rows, and the empty, no-match and error messages of the student list. */
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { AlertCircle, Search, Users } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { StudentsView } from './view';

/** Phone / card rows while the first page loads. */
export function RowSkeletons({ count = 9 }: { count?: number }) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading students"
      testID="students-loading"
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          className="min-h-16 flex-row items-center gap-3 border-b border-slate-100 px-4 py-2"
        >
          <Skeleton width={40} height={48} className="rounded-[10px]" />
          <View className="flex-1 gap-2">
            <Skeleton width={`${55 + ((i * 13) % 30)}%`} height={12} className="rounded-md" />
            <Skeleton width={`${35 + ((i * 7) % 20)}%`} height={10} className="rounded-md" />
          </View>
          <Skeleton width={52} height={12} className="rounded-md" />
        </View>
      ))}
    </View>
  );
}

/** Table rows while the first page loads (wide screens). */
export function TableSkeleton() {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading students"
      testID="students-loading"
      className="flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <View className="h-[37px] border-b border-slate-200 bg-slate-50" />
      {Array.from({ length: 10 }, (_, i) => (
        <View key={i} className="h-14 flex-row items-center gap-4 border-b border-slate-100 px-4">
          <Skeleton width={20} height={20} className="rounded-[6px]" />
          <Skeleton width={32} height={38} className="rounded-[8px]" />
          <View className="flex-1 gap-2">
            <Skeleton width={`${30 + ((i * 11) % 25)}%`} height={12} className="rounded-md" />
            <Skeleton width={`${20 + ((i * 7) % 15)}%`} height={10} className="rounded-md" />
          </View>
          <Skeleton width={80} height={12} className="rounded-md" />
          <Skeleton width={110} height={12} className="rounded-md" />
        </View>
      ))}
    </View>
  );
}

type Btn = { label: string; onPress: () => void; primary?: boolean; testID: string };

/** Empty, no-match or error message with its buttons. `wide` puts it in a bordered card. */
export function StateMessage({ v, wide }: { v: StudentsView; wide?: boolean }) {
  let tile = <Icon icon={Users} size={28} rawColor="#475569" />;
  let tileBg = 'bg-slate-100';
  let title = '';
  let text = '';
  let buttons: Btn[] = [];
  let template = false;
  let role: 'alert' | undefined;
  if (v.state === 'error') {
    tile = <Icon icon={AlertCircle} size={28} rawColor="#c10007" />;
    tileBg = 'bg-red-50';
    title = 'Couldn’t load students';
    text = 'No connection to the school server. Check the internet and try again.';
    buttons = [{ label: 'Try again', onPress: v.retry, primary: true, testID: 'students-retry' }];
    role = 'alert';
  } else if (v.state === 'empty') {
    title = `No students in Session ${v.year} yet`;
    if (v.readOnly) {
      text = 'The school office adds students. They’ll show here once they do.';
    } else {
      text = 'Add students one by one, or bring in a whole class from an Excel sheet.';
      buttons = [
        { label: 'Add student', onPress: v.onAdd, primary: true, testID: 'empty-add' },
        { label: 'Import from Excel', onPress: v.onImport, testID: 'empty-import' },
      ];
      template = true;
    }
  } else if (v.state === 'nomatch') {
    tile = <Icon icon={Search} size={28} rawColor="#475569" />;
    title = v.noMatch.title;
    text = v.noMatch.text;
    if (v.noMatch.hasQuery)
      buttons.push({ label: 'Clear search', onPress: v.clearSearch, testID: 'nomatch-clear' });
    else if (v.nFilters)
      buttons.push({
        label: 'Clear filters',
        onPress: v.clearFilters,
        testID: 'nomatch-clear-filters',
      });
    if (v.noMatch.canWiden)
      buttons.push({
        label: 'Search all classes',
        onPress: v.searchAllClasses,
        primary: true,
        testID: 'nomatch-widen',
      });
  }
  return (
    <View
      testID={`students-${v.state}`}
      accessibilityRole={role}
      className={cn(
        'items-center gap-2.5',
        wide
          ? 'flex-1 justify-center rounded-[12px] border border-slate-200 bg-white p-10'
          : 'px-7 pb-6 pt-14',
      )}
    >
      <View className={cn('h-16 w-16 items-center justify-center rounded-[20px]', tileBg)}>
        {tile}
      </View>
      <Text
        weight="semibold"
        className={cn('text-center', wide ? 'text-xl leading-[26px]' : 'text-lg leading-6')}
      >
        {title}
      </Text>
      <Text className="max-w-[420px] text-center text-[15px] leading-[21px] text-slate-600">
        {text}
      </Text>
      {buttons.length ? (
        <View
          className={cn(
            'gap-2 pt-2',
            wide ? 'flex-row flex-wrap justify-center' : 'w-full max-w-[360px]',
          )}
        >
          {buttons.map((b) => (
            <Pressable
              key={b.testID}
              testID={b.testID}
              accessibilityRole="button"
              onPress={b.onPress}
              className={cn(
                'min-h-12 items-center justify-center rounded-[12px] px-5 active:opacity-80',
                b.primary ? 'bg-slate-900' : 'border border-slate-300 bg-white',
              )}
            >
              <Text
                weight="semibold"
                className="text-[15px]"
                style={{ color: b.primary ? '#fff' : '#0f172a' }}
              >
                {b.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {template ? (
        <Pressable
          testID="empty-template"
          accessibilityRole="link"
          onPress={v.onTemplate}
          className="min-h-11 justify-center"
        >
          <Text weight="medium" className="text-sm text-slate-600 underline">
            Get the Excel template
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
