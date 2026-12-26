/**
 * "App sign-in code" (super-admin user menu dialog, and the card on the platform Overview like
 * dashboard/src/pages/SuperAdmin/PlatformAccessCode.tsx): the server's platform access code as text + QR.
 * Typed or scanned on the school-code screen it opens super-admin sign-in; it does not sign
 * anyone in. Fetched only while open (GET /api/platform/access-code, super_admin on
 * the super-admin host). Cached in the platform query namespace, which logout purges.
 * Web copies to the clipboard; native opens the share sheet (which has Copy), so no native
 * clipboard module is added.
 */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Copy, Eye, EyeOff, Share2 } from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { ErrorState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { CodeQr } from '@/features/school-codes/SchoolCodesScreen';
import { usePlatformApi } from '@/session/ApiProvider';
import { Card } from './kit';
import { usePlatformKey } from './ui';

function usePlatformCode(enabled: boolean) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const [copied, setCopied] = useState(false);
  const q = useQuery({
    queryKey: key('platform-code'),
    queryFn: ({ signal }) => platform.getPlatformCode(signal),
    enabled,
    staleTime: 0,
  });
  const code = q.data ?? null;

  const share = async () => {
    if (!code) return;
    if (Platform.OS === 'web') {
      try {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch {
        setCopied(false);
      }
      return;
    }
    await Share.share({ message: code }).catch(() => {});
  };

  return { q, code, copied, share };
}

const SHARE_ICON = Platform.OS === 'web' ? Copy : Share2;

/** Overview card (mockup "Super admin panel redesign"): code hidden until shown; QR with it. */
export function CodeCard() {
  const { q, code, copied, share } = usePlatformCode(true);
  const [shown, setShown] = useState(false);

  return (
    <Card
      testID="platform-code-card"
      title="App sign-in code"
      sub="Type it in the app's school code box to open this panel."
    >
      {q.isPending ? (
        <Skeleton height={44} width="100%" />
      ) : q.isError ? (
        <ErrorState message="Couldn't load the code." onRetry={() => void q.refetch()} />
      ) : code ? (
        <View className="gap-4">
          <View className="gap-2">
            <View className="h-11 items-center justify-center rounded-[10px] bg-slate-100 px-3">
              <Text
                testID="platform-code-value"
                weight="semibold"
                selectable={shown}
                numberOfLines={1}
                className="font-mono text-[15px] tracking-[3px]"
              >
                {shown ? code : '•••-••••'}
              </Text>
            </View>
            <View className="flex-row gap-2">
              <Button
                variant="outline"
                className="flex-1"
                icon={shown ? EyeOff : Eye}
                label={shown ? 'Hide' : 'Show'}
                onPress={() => setShown((s) => !s)}
              />
              <Button
                variant="outline"
                className="flex-1"
                icon={SHARE_ICON}
                label={Platform.OS === 'web' ? (copied ? 'Copied' : 'Copy') : 'Share'}
                onPress={() => void share()}
              />
            </View>
          </View>
          {shown ? <CodeQr code={code} size={180} /> : null}
        </View>
      ) : (
        <Text className="text-[14px] leading-5 text-slate-500">
          Not set up. Set PLATFORM_ACCESS_CODE on the server to turn it on.
        </Text>
      )}
    </Card>
  );
}

export function PlatformCodeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { q, code, copied, share } = usePlatformCode(open);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="App sign-in code"
      size="md"
      testID="platform-code-dialog"
    >
      {q.isPending ? (
        <Text size="sm" color="mutedForeground" className="text-center">
          Loading…
        </Text>
      ) : q.isError ? (
        <ErrorState message="Couldn't load the code." onRetry={() => void q.refetch()} />
      ) : code ? (
        <View className="items-center gap-3">
          <CodeQr code={code} size={200} />
          <Text
            testID="platform-code-value"
            size="xl"
            weight="bold"
            selectable
            className="font-mono tracking-widest"
          >
            {code}
          </Text>
          <Text size="sm" color="mutedForeground" className="text-center">
            Scan or type it on the app&apos;s school-code screen to open super-admin sign-in. Your
            email and password are still required.
          </Text>
          <Button
            testID="platform-code-share"
            variant="outline"
            icon={SHARE_ICON}
            label={Platform.OS === 'web' ? (copied ? 'Copied' : 'Copy code') : 'Share or copy'}
            onPress={() => void share()}
          />
        </View>
      ) : (
        <Text
          testID="platform-code-unset"
          size="sm"
          color="mutedForeground"
          className="text-center"
        >
          Not set up. Set PLATFORM_ACCESS_CODE on the server to enable it.
        </Text>
      )}
    </Dialog>
  );
}
