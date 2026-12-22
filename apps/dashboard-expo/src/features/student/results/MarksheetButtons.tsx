/**
 * The marksheet PDF. On the web it opens in a new tab; in the app it opens in the device's PDF
 * viewer or goes to the share sheet.
 */
import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Download, FileText, Loader2, Share2 } from '@/components/ui/icons';
import { isApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useApi } from '@/session/ApiProvider';
import { useMyId } from '../hooks';
import { openMarksheet } from '../share-marksheet';

const WEB = Platform.OS === 'web';
const GENERIC = 'Couldn’t open the marksheet. Try again in a moment.';

/** No connection in plain words, the server's own reason (e.g. not published), else a general line. */
function message(e: unknown): string {
  if (!isApiError(e)) return GENERIC;
  if (e.isTransport) return 'Couldn’t open the marksheet. Check your connection and try again.';
  return (e.status ?? 0) >= 500 || !e.message ? GENERIC : e.message;
}

export function useMarksheet(year: number, exam: string) {
  const { student } = useApi();
  const studentId = useMyId();
  const [busy, setBusy] = useState<'view' | 'share' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const openWeb = async (id: number) => {
    // Open the tab at once so pop-up blockers allow it, then point it at the PDF.
    const tab = typeof window !== 'undefined' ? window.open('', '_blank') : null;
    try {
      const blob = await student.marksheetPdf({ studentId: id, year, exam });
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
      if (tab) tab.location.href = url;
      else window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      tab?.close();
      throw e;
    }
  };

  const open = async (mode: 'view' | 'share') => {
    if (!studentId || inFlight.current) return; // double-tap guard
    inFlight.current = true;
    setBusy(mode);
    setError(null);
    try {
      if (WEB) await openWeb(studentId);
      else {
        const r = await openMarksheet(student, { studentId, year, exam }, mode);
        if (r === 'unavailable') setError('This device can’t open or share the PDF.');
      }
    } catch (e) {
      setError(message(e));
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };
  return { busy, error, open, ready: !!studentId };
}

/** `docked`: large and side by side, in the bar at the bottom of a phone. */
export function MarksheetButtons({
  m,
  docked,
}: {
  m: ReturnType<typeof useMarksheet>;
  docked?: boolean;
}) {
  const off = m.busy !== null || !m.ready;
  const size = docked ? 'lg' : 'default';
  const cls = docked ? 'grow basis-0' : 'h-11';
  return (
    <View className={cn('flex-row gap-2', !docked && 'shrink-0')}>
      <Button
        testID="download-marksheet"
        size={size}
        className={cls}
        icon={m.busy === 'view' ? Loader2 : WEB ? Download : FileText}
        label={m.busy === 'view' ? 'Opening PDF…' : WEB ? 'Download marksheet' : 'View marksheet'}
        disabled={off}
        onPress={() => void m.open('view')}
      />
      {WEB ? null : (
        <Button
          testID="share-marksheet"
          variant="outline"
          size={size}
          className={cls}
          icon={m.busy === 'share' ? Loader2 : Share2}
          label={m.busy === 'share' ? 'Preparing…' : 'Share'}
          disabled={off}
          onPress={() => void m.open('share')}
        />
      )}
    </View>
  );
}
