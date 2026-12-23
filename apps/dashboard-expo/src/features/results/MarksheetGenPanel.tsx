/**
 * Background marksheet generation progress, replicating dashboard/src/components/
 * MarksheetGenProgress.tsx: the full panel (Results page, while not complete) and the compact
 * one (published exam rows). Live over the socket. GET /api/marksheets/exams/:id/status is polled
 * every 8 s while running without the socket (60 s with it) and every 60 s while bundles are stale.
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
  isQueueActive,
  MARKSHEET_STALE_POLL_MS,
  marksheetPollMs,
  marksheetTopic,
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
        const prev = qc.getQueryData<MarksheetGenStatus>(queryKey);
        qc.setQueryData<MarksheetGenStatus>(queryKey, applyLivePush(prev, next));
        // Pushes carry no stale list: refetch the full status when generation has just finished.
        // Not on every complete frame: the server sends one on each subscribe.
        if (prev && !isGenComplete(prev) && isGenComplete(next))
          void qc.invalidateQueries({ queryKey });
      },
      onConnection: (up) => {
        setConnected(up);
        // Frames missed while the link was down: refetch once the socket is back.
        if (!up) wasDown = true;
        else if (wasDown) {
          wasDown = false;
          // A request already on its way is enough; the snapshot brings the current counts.
          void qc.invalidateQueries({ queryKey }, { cancelRefetch: false });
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

/**
 * `idlePoll: false` (list rows): stop polling when nothing is generating; exam mutations and remount recheck.
 * `fastUntil` (epoch ms): poll every 5 s until then, while the socket is down.
 */
export function useMarksheetStatus(
  examId: number | undefined,
  { idlePoll = true, fastUntil = 0 } = {},
) {
  const { marks } = useApi();
  const { resolution } = useTenant();
  const connected = useMarksheetLive(examId, resolution.tenantKey);
  return useQuery({
    queryKey: privateQueryKey(resolution.tenantKey, 'marksheet-gen-status', examId ?? 0),
    queryFn: ({ signal }) => marks.marksheetStatus(examId!, signal),
    enabled: !!examId,
    refetchInterval: (q) => {
      // Live pushes cover every change except the stale list, which only polling refreshes.
      // While generating, a slow poll still heals a lost push or a late, older response.
      if (connected && !hasStaleBundles(q.state.data))
        return isQueueActive(q.state.data) ? MARKSHEET_STALE_POLL_MS : false;
      if (!connected && Date.now() < fastUntil) return 5_000;
      return !idlePoll && q.state.data?.total === 0 ? false : marksheetPollMs(q.state.data);
    },
  });
}

/**
 * One muted line "<exam>: marksheets re-creating 12/40" while the year-end marksheets of an exam
 * are being re-rendered (e.g. after a pass-rule change). Hidden when nothing is running.
 * `watch`: results are catching up, so without the socket poll every 5 s and for 30 s after, until
 * the server has queued the re-renders (the generic hook stops once everything looks complete).
 * With the socket, the line shows from the first finished PDF.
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
  const [until, setUntil] = useState(0);
  const { data } = useMarksheetStatus(examId, {
    idlePoll: false,
    fastUntil: watch ? Infinity : until,
  });
  useEffect(() => {
    if (!watch) return;
    return () => setUntil(Date.now() + 30_000);
  }, [watch]);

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
