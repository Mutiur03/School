/**
 * Platform (super-admin) sign-in, opened by the platform access code (typed or scanned)
 * on the school-code screen. Same card as the web login with the role locked to Super Admin: email + password
 * (dashboard/src/pages/Common/Login.tsx). No school code; it talks to the build's super-admin
 * origin only.
 */
import { useMutation } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  AuthAlert,
  AuthFooterLink,
  AuthLayout,
  FieldLabel,
  RoundIcon,
  SigningAs,
} from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Loader2, LogIn, ShieldCheck } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { FormChain } from '@/components/ui/form-chain';
import { PasswordInput } from '@/components/ui/PasswordInput';
import {
  buildSuperAdminLoginBody,
  platformLoginErrorMessage,
  requirePlatformSession,
} from '@/features/platform/auth';
import { platformSchemas } from '@/features/platform/schemas';
import { homeForRole, safeNext } from '@/navigation/role-routes';
import { useSwitchSchool } from '@/school/useSwitchSchool';
import { useApi, useSession } from '@/session/ApiProvider';
import { SessionBoot } from '@/session/SessionBoot';
import { useTenant } from '@/tenant/TenantProvider';

export default function PlatformLoginScreen() {
  const { auth, session: manager } = useApi();
  const session = useSession();
  const { resolution } = useTenant();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const switchSchool = useSwitchSchool();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const login = useMutation({
    mutationFn: async (body: { email: string; password: string }) => {
      // Checked before signIn, which is what persists the refresh token.
      await manager.signIn(requirePlatformSession(await auth.loginSuperAdmin(body)));
    },
  });

  if (resolution.source !== 'platform') {
    return <Redirect href={resolution.source === 'unresolved' ? '/join' : '/login'} />;
  }
  if (session.status === 'authenticated') {
    const home = homeForRole(session.user?.role, resolution.source);
    if (home) {
      return <Redirect href={safeNext(next, session.user?.role, resolution.source) ?? home} />;
    }
  }
  if (session.status === 'unknown') {
    // Saved native session: go straight to the saved role's screens; the gate there confirms it.
    const home = session.provisional
      ? homeForRole(session.provisional.role, resolution.source)
      : null;
    if (home)
      return (
        <Redirect href={safeNext(next, session.provisional?.role, resolution.source) ?? home} />
      );
    return <SessionBoot />;
  }

  const submit = () => {
    if (login.isPending) return;
    const built = buildSuperAdminLoginBody(email, password, platformSchemas);
    if (!built.ok) {
      setFormError(built.error);
      return;
    }
    setFormError(null);
    login.mutate(built.value);
  };
  const error = formError ?? (login.isError ? platformLoginErrorMessage(login.error) : null);

  return (
    <AuthLayout
      testID="platform-login-screen"
      title="Sign in"
      description="Platform administration"
      top={<RoundIcon icon={ShieldCheck} size={72} />}
      footer={
        <AuthFooterLink
          testID="platform-login-use-code"
          label="Use a school code instead"
          disabled={login.isPending}
          onPress={() => void switchSchool()}
        />
      }
    >
      <SigningAs testID="platform-login-role" icon={ShieldCheck} role="super admin" />
      <FormChain onSubmit={submit}>
        <View className="gap-1.5">
          <FieldLabel nativeID="platform-email-label">Email</FieldLabel>
          <Input
            testID="platform-login-email"
            accessibilityLabel="Email"
            size="lg"
            value={email}
            onChangeText={setEmail}
            placeholder="superadmin@example.com"
            keyboardType="email-address"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={254}
          />
        </View>
        <View className="gap-1.5">
          <FieldLabel nativeID="platform-password-label">Password</FieldLabel>
          <PasswordInput
            testID="platform-login-password"
            label="Password"
            size="lg"
            value={password}
            onChangeText={setPassword}
            autoCapitalize="none"
          />
        </View>
      </FormChain>
      {error ? <AuthAlert message={error} /> : null}
      <Button
        testID="platform-login-submit"
        size="lg"
        icon={login.isPending ? Loader2 : LogIn}
        label={login.isPending ? 'Signing in…' : 'Sign in as super admin'}
        disabled={login.isPending}
        onPress={submit}
      />
    </AuthLayout>
  );
}
