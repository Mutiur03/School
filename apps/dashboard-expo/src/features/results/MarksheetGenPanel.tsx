/**
 * Background marksheet generation progress, replicating dashboard/src/components/
 * MarksheetGenProgress.tsx: the full panel (Results page, while not complete) and the compact
 * one (published exam rows). Polls GET /api/marksheets/exams/:id/status the way the web does:
 * every 8 s while running, every 60 s while class bundles are stale, otherwise not at all.
 */
import { useSchoolClasses } from '@/features/school-classes/useSchoolClasses';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { plural } from '@/features/admin/errors';
import {
  applyLivePush,
  formatBundleScope,
  genPanelView,
  hasStaleBundles,
  isGenComplete,
  marksheetPollMs,
  marksheetTopic,
  marksheetYearTopic,
  parseMarksheetStatus,
  type MarksheetGenStatus,
} from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { privateQueryKey } from '@/tenant/query-keys';
import { useTenant } from '@/tenant/TenantProvider';
import { useTheme } from '@/theme/ThemeProvider';
import { cn } from '@/lib/utils';

/**
 * Live progress for one exam, over the shared socket (lib/api/live-hub.ts). Pushes are folded into
 * the same query the panel reads. Returns whether the socket is connected.
 */
function useMarksheetLive(examId: number | undefined, tenantKey: string): boolean {
  const { live } = useApi();
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!examId) return;
    const queryKey = privateQueryKey(tenantKey, 'marksheet-gen-status', examId);
    let wasDown = false;
    const off = live.subscribe(marksheetTopic(examId), {
      onMessage: (event, data) => {
        if (event !== 'progress') return;
        const next = parseMarksheetStatus(data);
        qc.setQueryData<MarksheetGenStatus>(queryKey, (prev) => applyLivePush(prev, next));
        // Pushes carry no stale list: once complete, refetch for the authoritative status.
        if (isGenComplete(next)) void qc.invalidateQueries({ queryKey });
      },
      onConnection: (up) => {
        setConnected(up);
        // Frames missed while the link was down: refetch once the socket is back.
        if (!up) wasDown = true;
        else if (wasDown) {
          wasDown = false;
          void qc.invalidateQueries({ queryKey });
        }
      },
    });
    return () => {
      off();
      setConnected(false);
    };
  }, [examId, tenantKey, live, qc]);
  return connected;
}

/** `idlePoll: false` (list rows): stop polling when nothing is generating; exam mutations and remount recheck. */
export function useMarksheetStatus(examId: number | undefined, { idlePoll = true } = {}) {
  const { marks } = useApi();
  const { resolution } = useTenant();
  const connected = useMarksheetLive(examId, resolution.tenantKey);
  return useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'marksheet-gen-status', examId ?? 0),
    queryFn: ({ signal }) => marks.marksheetStatus(examId!, signal),
    enabled: !!examId,
    refetchInterval: (q) => {
      // Live pushes cover every change except the stale list, which only polling refreshes.
      if (connected && !hasStaleBundles(q.state.data)) return false;
      return !idlePoll && q.state.data?.total === 0 ? false : marksheetPollMs(q.state.data);
    },
  });
}

/**
 * One muted line "<exam>: marksheets re-creating 12/40" while the year-end marksheets of an exam
 * are being re-rendered (e.g. after a pass-rule change). Hidden when nothing is running.
 * `watch`: results are catching up, so poll every 5 s and for 30 s after, until the server has
 * queued the re-renders (the generic hook stops polling once everything looks complete).
 */
export function MarksheetRecreateLine({
  examId,
  name,
  watch,
}: {
  examId: number;
  name: string;
  watch: boolean;
}) {
  const { refetch, data } = useMarksheetStatus(examId, { idlePoll: false });
  const [until, setUntil] = useState(0);
  useEffect(() => {
    if (!watch) return;
    return () => setUntil(Date.now() + 30_000);
  }, [watch]);
  useEffect(() => {
    const id = setInterval(() => {
      if (watch || Date.now() < until) void refetch();
    }, 5_000);
    return () => clearInterval(id);
  }, [watch, until, refetch]);

  if (!data || !genPanelView(data).active) return null;
  const v = genPanelView(data);
  return (
    <Text size="xs" color="mutedForeground" tabular testID={`marksheet-recreate-${examId}`}>
      {`${name}: marksheets re-creating ${v.count}. Downloads may wait until they finish.`}
    </Text>
  );
}

function Bar({ percent, complete, thin }: { percent: number; complete: boolean; thin?: boolean }) {
  return (
    <View className={cn('bg-muted w-full overflow-hidden rounded-full', thin ? 'h-1.5' : 'h-2')}>
      <View
        className={cn('h-full rounded-full', complete ? 'bg-green-500' : 'bg-primary')}
        style={{ width: `${percent}%` }}
      />
    </View>
  );
}

/** Compact live progress of one exam's marksheets, for the exams list. */
export function ExamGenProgress({ examId }: { examId: number }) {
  const { data } = useMarksheetStatus(examId, { idlePoll: false });
  return <MarksheetGenPanel status={data} compact testID={`exam-gen-${examId}`} />;
}

/**
 * Live progress of the year's full-year marksheets (one PDF per student with all exams). They
 * belong to no single exam, so they get their own line. Hidden once all are made. Socket only: the
 * server sends a snapshot on subscribe, so there is nothing to fetch.
 */
export function YearGenProgress({ year, className }: { year: number; className?: string }) {
  const { live } = useApi();
  const [got, setGot] = useState<{ year: number; status: MarksheetGenStatus } | null>(null);
  useEffect(
    () =>
      live.subscribe(marksheetYearTopic(year), {
        onMessage: (event, data) => {
          if (event === 'progress') setGot({ year, status: parseMarksheetStatus(data) });
        },
      }),
    [live, year],
  );
  const s = got?.year === year ? got.status : null;
  if (!s || s.total === 0 || isGenComplete(s)) return null;
  return (
    <View
      className={cn(
        'gap-1.5 rounded-[12px] border border-slate-200 bg-white px-3.5 py-2.5',
        className,
      )}
      testID="year-gen"
    >
      <View className="flex-row justify-between gap-3">
        <Text weight="medium" className="flex-1 text-[13px]">
          {`Full-year marksheets ${year}`}
        </Text>
        <Text tabular className="text-[13px] text-slate-500">
          {`${s.done.toLocaleString('en-US')} of ${s.total.toLocaleString('en-US')}`}
        </Text>
      </View>
      <Bar percent={genPanelView(s).percent} complete={false} thin />
      {s.failed > 0 ? (
        <Text size="xs" color="destructive">
          {plural(s.failed, 'marksheet')} failed to generate
        </Text>
      ) : null}
    </View>
  );
}

export function MarksheetGenPanel({
  status,
  compact = false,
  testID = 'marksheet-gen',
}: {
  status: MarksheetGenStatus | null | undefined;
  compact?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const { label } = useSchoolClasses();
  if (!status || status.total === 0) return null;
  const v = genPanelView(status);

  if (compact) {
    return (
      <View className="mt-2 w-44 gap-0.5" testID={`${testID}-compact`}>
        <View className="flex-row justify-between">
          <Text size="xs" weight="medium" color="mutedForeground" className="text-[10px]">
            {v.compactTitle}
          </Text>
          <Text size="xs" color="mutedForeground" tabular className="text-[10px]">
            {v.count}
          </Text>
        </View>
        <Bar percent={v.percent} complete={v.complete} thin />
        {status.failed > 0 ? (
          <Text size="xs" color="destructive" className="text-[10px]">
            {status.failed} failed
          </Text>
        ) : null}
        {v.bundleProgress ? (
          <Text size="xs" color="mutedForeground" tabular className="text-[10px]">
            Bundles {status.bundles.done}/{status.bundles.total}
          </Text>
        ) : null}
        {v.stale.map((b) => (
          <Text key={`${b.class}-${b.section}`} size="xs" className="text-[10px] text-amber-600">
            • {formatBundleScope(b, label)}
          </Text>
        ))}
      </View>
    );
  }

  return (
    <View
      className="border-border bg-muted/30 gap-3 rounded-lg border p-4"
      accessibilityLiveRegion="polite"
      testID={testID}
    >
      <View className="flex-row items-center justify-between gap-3">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          {!v.complete && v.active ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : null}
          <View className="min-w-0 flex-1">
            <Text weight="medium">{v.title}</Text>
            {!v.complete && v.active ? (
              <Text size="xs" color="mutedForeground">
                Downloads wait for a fresh PDF — this may take a minute.
              </Text>
            ) : null}
          </View>
        </View>
        <Text weight="semibold" tabular>
          {v.count}
        </Text>
      </View>
      <Bar percent={v.percent} complete={v.complete} />
      {v.showBundles ? (
        <View className="gap-1">
          <View className="flex-row justify-between">
            <Text size="xs" color="mutedForeground">
              {v.bundleLabel}
            </Text>
            {v.bundleCount ? (
              <Text size="xs" color="mutedForeground" tabular>
                {v.bundleCount}
              </Text>
            ) : null}
          </View>
          {v.stale.map((b) => (
            <Text key={`${b.class}-${b.section}`} size="xs" className="text-amber-600">
              • {formatBundleScope(b, label)} — refreshes on download
            </Text>
          ))}
          {status.bundles.failed > 0 ? (
            <View className="gap-0.5">
              <Text size="xs" color="destructive">
                {plural(status.bundles.failed, 'bundle')} failed to generate
              </Text>
              {status.bundles.failedItems.map((b) => (
                <Text key={`fail-${b.class}-${b.section}`} size="xs" color="destructive">
                  • {formatBundleScope(b, label)}
                  {b.error ? ` — ${b.error}` : ''}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
      {status.failed > 0 ? (
        <Text size="xs" color="destructive">
          {plural(status.failed, 'marksheet')} failed to generate
        </Text>
      ) : null}
    </View>
  );
}
