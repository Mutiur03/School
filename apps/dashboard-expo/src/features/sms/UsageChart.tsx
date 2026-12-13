/**
 * "Credits used" card: 7 / 30 / 90 day toggle, stacked bars by kind (attendance, notices and
 * texts, other), a dashed line at the usual day, y labels at max / half / 0, and a tap on a bar
 * to read that day. School days only; the 90-day view shows weeks.
 */
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { Card } from '@/features/sms/look';
import { USAGE_RANGES, usageModel, type UsageRange } from '@/features/sms/overview-model';
import type { SmsUsageDay } from '@/lib/api';
import { cn } from '@/lib/utils';

const KINDS = [
  { key: 'attendance', label: 'Attendance', className: 'bg-blue-600' },
  { key: 'notices', label: 'Notices and texts', className: 'bg-amber-500' },
  { key: 'other', label: 'Other', className: 'bg-slate-400' },
] as const;

function RangeToggle({
  value,
  onChange,
}: {
  value: UsageRange;
  onChange: (r: UsageRange) => void;
}) {
  return (
    <View className="bg-muted flex-row rounded-[10px] p-[3px]" role="radiogroup">
      {USAGE_RANGES.map((r) => {
        const on = r === value;
        return (
          <Pressable
            key={r}
            role="radio"
            aria-checked={on}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(r)}
            className={cn('rounded-lg px-3 py-1', on && 'bg-background shadow-sm')}
            testID={`sms-range-${r}`}
          >
            <Text
              size="xs"
              weight={on ? 'semibold' : 'medium'}
              color={on ? undefined : 'mutedForeground'}
            >
              {r}d
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function UsageChart({
  days,
  today,
  loading,
  tall,
}: {
  days: SmsUsageDay[] | undefined;
  today: string;
  loading: boolean;
  /** Laptop and tablet: a 190px chart, as in the mockup (phones 140px). */
  tall?: boolean;
}) {
  const plot = tall ? 'h-[190px]' : 'h-[140px]';
  const [range, setRange] = useState<UsageRange>(30);
  const [picked, setPicked] = useState<string | null>(null);
  const m = useMemo(() => usageModel(days ?? [], range, today), [days, range, today]);
  const pick = m.bars.find((b) => b.key === picked) ?? null;
  const per = m.unit === 'week' ? 'week' : 'school day';
  const avgPct = m.max ? Math.min(100, (m.avg / m.max) * 100) : 0;

  return (
    <Card testID="sms-usage-card" className={tall ? 'p-5' : 'p-4'}>
      <View className="gap-3">
        <View className="flex-row items-center justify-between gap-2">
          <Text size="base" weight="semibold">
            Credits used
          </Text>
          <RangeToggle
            value={range}
            onChange={(r) => {
              setRange(r);
              setPicked(null);
            }}
          />
        </View>
        <View className="min-h-[36px]">
          {pick ? (
            <>
              <Text size="xs" color="mutedForeground">
                {pick.long}
              </Text>
              <Text size="sm" tabular>
                <Text size="sm" weight="semibold" tabular>
                  {pick.total.toLocaleString()}
                </Text>
                {` credits: ${pick.attendance} attendance, ${pick.notices} notices and texts, ${pick.other} other`}
              </Text>
            </>
          ) : (
            <>
              <Text size="xs" color="mutedForeground">
                Last {range} days
              </Text>
              <Text size="sm" tabular>
                <Text size="sm" weight="semibold" tabular>
                  {m.total.toLocaleString()}
                </Text>
                {` credits, about ${Math.round(m.avg).toLocaleString()} on a usual ${per}`}
              </Text>
            </>
          )}
        </View>
        {loading && !days ? (
          <Skeleton height={tall ? 190 : 140} />
        ) : (
          <View className="flex-row gap-2" testID="sms-usage-chart">
            <View className={cn(plot, 'w-9 items-end justify-between')}>
              {m.ticks.map((t, i) => (
                <Text key={i} size="xs" color="mutedForeground" tabular className="leading-none">
                  {t.toLocaleString()}
                </Text>
              ))}
            </View>
            <View className="flex-1">
              <View className={plot} accessibilityLabel={`Credits used per ${per}`}>
                {[0, 50, 100].map((p) => (
                  <View
                    key={p}
                    pointerEvents="none"
                    className="border-border absolute left-0 right-0 border-t"
                    style={{ bottom: `${p}%` }}
                  />
                ))}
                <View className="h-full flex-row items-end gap-px">
                  {m.bars.map((b) => {
                    const on = picked === b.key;
                    return (
                      <Pressable
                        key={b.key}
                        onPress={() => setPicked(on ? null : b.key)}
                        className={cn(
                          'h-full flex-1 items-center justify-end rounded-sm',
                          on && 'bg-muted',
                        )}
                        accessibilityLabel={`${b.long}: ${b.total} credits`}
                      >
                        <View
                          className={cn(
                            'w-full max-w-[18px] overflow-hidden rounded-t-[3px]',
                            picked && !on && 'opacity-40',
                          )}
                          style={{
                            height: `${b.total ? Math.max(2, (b.total / m.max) * 100) : 0}%`,
                          }}
                        >
                          {[...KINDS]
                            .reverse()
                            .map((k) =>
                              b[k.key] > 0 ? (
                                <View
                                  key={k.key}
                                  className={k.className}
                                  style={{ flexGrow: b[k.key], flexBasis: 0 }}
                                />
                              ) : null,
                            )}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                {m.avg > 0 ? (
                  <View
                    pointerEvents="none"
                    className="border-foreground/50 absolute left-0 right-0 border-t border-dashed"
                    style={{ bottom: `${avgPct}%` }}
                  />
                ) : null}
              </View>
              <View className="mt-1 h-4 flex-row">
                {m.bars.map((b, i) => (
                  <View key={b.key} className="flex-1 items-center overflow-visible">
                    {m.labelled.has(i) ? (
                      <Text
                        size="xs"
                        color="mutedForeground"
                        tabular
                        numberOfLines={1}
                        className="w-16 text-center"
                      >
                        {b.label}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}
        <View className="flex-row flex-wrap gap-x-4 gap-y-1">
          {KINDS.map((k) => (
            <View key={k.key} className="flex-row items-center gap-1.5">
              <View className={cn('h-2.5 w-2.5 rounded-sm', k.className)} />
              <Text size="xs" color="mutedForeground">
                {k.label}
              </Text>
            </View>
          ))}
          <View className="flex-row items-center gap-1.5">
            <View className="border-foreground/50 w-3 border-t border-dashed" />
            <Text size="xs" color="mutedForeground">
              Usual {m.unit === 'week' ? 'week' : 'day'}
            </Text>
          </View>
        </View>
        <Text size="xs" color="mutedForeground">
          School days only. Fridays with no texts are left out.
        </Text>
      </View>
    </Card>
  );
}
