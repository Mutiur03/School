/** Step 2: "You're joining X" — confirm before the app switches tenant. */
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { AuthAlert, AuthLayout, SchoolMark } from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { appConfig } from '@/config/env';
import { ROLE_LABEL } from '@/features/auth/login-form';
import { useSchool } from '@/school/SchoolProvider';
import { resolveFileUrl } from '@/tenant/branding';
import { useTenant } from '@/tenant/TenantProvider';

export default function ConfirmSchoolScreen() {
  const router = useRouter();
  const { pending, setPending, confirmPending } = useSchool();
  const { resolution } = useTenant();
  const [confirmedHost, setConfirmedHost] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Navigate only once the providers have re-keyed to the confirmed school.
  if (confirmedHost && resolution.host === confirmedHost) return <Redirect href="/login" />;
  if (!pending) return <Redirect href="/join" />;
  const busy = confirmedHost !== null;
  const { school, tenant, roleHint } = pending;

  return (
    <AuthLayout
      testID="confirm-screen"
      title="Is this your school?"
      description={
        roleHint
          ? `This code is for ${ROLE_LABEL[roleHint].toLowerCase()} sign-in.`
          : 'Check this is your school before you sign in.'
      }
    >
      <View className="border-border items-center gap-3 rounded-2xl border px-4 py-6">
        <SchoolMark logoUrl={resolveFileUrl(school.logo, appConfig.cdnUrl)} size={72} />
        <Text size="lg" weight="bold" className="text-center" testID="confirm-school-name">
          {school.name}
        </Text>
        <Text
          size="sm"
          color="mutedForeground"
          className="text-center"
          testID="confirm-school-host"
        >
          {tenant.host}
        </Text>
        {roleHint ? (
          <View className="bg-muted rounded-full px-3 py-1">
            <Text size="xs" weight="semibold">
              {`${ROLE_LABEL[roleHint]} sign-in`}
            </Text>
          </View>
        ) : null}
      </View>
      {error ? <AuthAlert message={error} /> : null}
      <Button
        testID="confirm-school"
        size="lg"
        label={busy ? 'Saving…' : 'Yes, continue'}
        disabled={busy}
        onPress={async () => {
          setError(null);
          setConfirmedHost(tenant.host);
          try {
            await confirmPending();
          } catch {
            setError("Couldn't save the school on this device. Try again.");
            setConfirmedHost(null);
          }
        }}
      />
      <Button
        variant="outline"
        size="lg"
        label="No, enter another code"
        onPress={() => {
          setPending(null);
          router.replace('/join');
        }}
      />
    </AuthLayout>
  );
}
