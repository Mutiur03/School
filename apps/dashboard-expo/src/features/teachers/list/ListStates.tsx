/** Loading rows, and the empty, no-match and error messages of the teacher list. */
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { AlertCircle, Search, Users } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/utils';
import type { TeachersView } from './view';

/** Phone / card rows while the list loads: a round photo and two bars. */
export function TeacherSkeletons({ count = 9 }: { count?: number }) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading teachers"
      testID="teachers-loading"
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          className="h-16 flex-row items-center gap-3 border-b border-slate-100 px-4 py-2"
        >
          <Skeleton width={44} height={44} className="rounded-full" />
          <View className="flex-1 gap-2">
            <Skeleton width={`${50 + ((i * 13) % 30)}%`} height={12} className="rounded-md" />
            <Skeleton width={`${35 + ((i * 7) % 25)}%`} height={10} className="rounded-md" />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Table rows while the list loads (1024px and up). */
export function TeacherTableSkeleton() {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading teachers"
      testID="teachers-loading"
      className="flex-1 overflow-hidden rounded-[12px] border border-slate-200 bg-white"
    >
      <View className="h-[37px] border-b border-slate-200 bg-slate-50" />
      {Array.from({ length: 10 }, (_, i) => (
        <View key={i} className="h-14 flex-row items-center gap-4 border-b border-slate-100 px-4">
          <Skeleton width={20} height={20} className="rounded-[6px]" />
          <Skeleton width={36} height={36} className="rounded-full" />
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
export function TeacherStateMessage({ v, wide }: { v: TeachersView; wide?: boolean }) {
  let tile = <Icon icon={Users} size={28} rawColor="#475569" />;
  let tileBox = 'h-16 w-16 rounded-[20px] bg-slate-100';
  let title = '';
  let text = '';
  let buttons: Btn[] = [];
  let template = false;
  let role: 'alert' | undefined;
  if (v.state === 'error') {
    tile = <Icon icon={AlertCircle} size={26} rawColor="#c10007" />;
    tileBox = 'h-14 w-14 rounded-[18px] bg-red-50';
    title = 'Couldn’t load teachers';
    text = 'No connection to the school server. Check the internet and try again.';
    buttons = [{ label: 'Try again', onPress: v.retry, primary: true, testID: 'teachers-retry' }];
    role = 'alert';
  } else if (v.state === 'empty') {
    title = 'No teachers yet';
    text = 'Add each teacher once. They sign in with their email and a password you give them.';
    buttons = [
      { label: 'Add teacher', onPress: v.onAdd, primary: true, testID: 'teachers-empty-add' },
      { label: 'Import from Excel', onPress: v.onImport, testID: 'teachers-empty-import' },
    ];
    template = true;
  } else if (v.state === 'nomatch') {
    tile = <Icon icon={Search} size={26} rawColor="#475569" />;
    tileBox = 'h-14 w-14 rounded-[18px] bg-slate-100';
    title = v.noMatch.title;
    text = v.noMatch.text;
    if (v.query.trim())
      buttons.push({
        label: 'Clear search',
        onPress: v.clearSearch,
        testID: 'teachers-nomatch-clear',
      });
    if (v.noMatch.narrowed)
      buttons.push({
        label: 'Show all teachers',
        onPress: v.showAll,
        testID: 'teachers-nomatch-all',
      });
  }
  const stacked = v.state === 'empty' && !wide;
  // Wide screens: one 64px tile, 30px icon and 48px buttons for every message.
  if (wide) {
    tileBox = cn('h-16 w-16 rounded-[20px]', v.state === 'error' ? 'bg-red-50' : 'bg-slate-100');
    tile = (
      <Icon
        icon={v.state === 'error' ? AlertCircle : v.state === 'nomatch' ? Search : Users}
        size={30}
        rawColor={v.state === 'error' ? '#c10007' : '#475569'}
      />
    );
  }
  return (
    <View
      testID={`teachers-${v.state}`}
      accessibilityRole={role}
      className={cn(
        'items-center gap-2.5',
        wide
          ? 'flex-1 justify-center rounded-[12px] border border-slate-200 bg-white p-10'
          : v.state === 'nomatch'
            ? 'px-7 pb-6 pt-14'
            : 'px-7 pb-6 pt-16',
      )}
    >
      <View className={cn('items-center justify-center', tileBox)}>{tile}</View>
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
            'gap-2',
            stacked ? 'w-full max-w-[360px] pt-3' : 'flex-row flex-wrap justify-center pt-2',
          )}
        >
          {buttons.map((b) => (
            <Pressable
              key={b.testID}
              testID={b.testID}
              accessibilityRole="button"
              onPress={b.onPress}
              className={cn(
                'items-center justify-center rounded-[12px] active:opacity-80',
                wide ? 'min-h-12 px-5' : v.state === 'nomatch' ? 'min-h-11 px-4' : 'min-h-12 px-7',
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
          testID="teachers-empty-template"
          accessibilityRole="link"
          onPress={v.onTemplate}
          className="min-h-11 justify-center"
        >
          <Text weight="medium" className="text-sm text-slate-600">
            Get the Excel template
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
