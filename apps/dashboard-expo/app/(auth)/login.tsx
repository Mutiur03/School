/**
 * Step 3: sign in at the chosen school. A role code locks the form to that role (no tabs); a
 * school-wide code offers every role. The server still decides the role at login.
 */
import { useMutation } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  AuthAlert,
  AuthFooterLink,
  AuthLayout,
  FieldError,
  FieldHint,
  FieldLabel,
  SchoolBrand,
  SigningAs,
  TextLink,
} from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import {
  BookOpen,
  GraduationCap,
  Loader2,
  LogIn,
  ShieldCheck,
  type LucideIcon,
} from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { FormChain } from '@/components/ui/form-chain';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Text } from '@/components/ui/Text';
import {
  buildLoginBody,
  LOGIN_FIELDS,
  loginErrorMessage,
  ROLE_LABEL,
  type LoginBody,
} from '@/features/auth/login-form';
import { effectiveLoginRole, lockedLoginRole, loginRoles } from '@/features/auth/role-lock';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { appConfig } from '@/config/env';
import { requireDeploymentRole } from '@/navigation/deployment-lock';
import { homeForRole, PLATFORM_LOGIN, safeNext, type AppRole } from '@/navigation/role-routes';
import { useSchool } from '@/school/SchoolProvider';
import { useSwitchSchool } from '@/school/useSwitchSchool';
import { useApi, useSession } from '@/session/ApiProvider';
import { SessionBoot } from '@/session/SessionBoot';
import { useTenant } from '@/tenant/TenantProvider';
import { useTheme } from '@/theme/ThemeProvider';

export default function LoginScreen() {
  const { auth, session: manager } = useApi();
  const session = useSession();
  const { resolution, branding } = useTenant();
  const { selection } = useSchool();
  const switchSchool = useSwitchSchool();
  const router = useRouter();
  const { role: urlRole, next } = useLocalSearchParams<{ role?: string; next?: string }>();
  const locked = lockedLoginRole(selection, resolution, urlRole, appConfig.lockedRole);
  const [chosenRole, setRole] = useState<AppRole>(selection?.roleHint ?? 'admin');
  const role = effectiveLoginRole(locked, chosenRole);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [idError, setIdError] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);
  const wide = useBreakpoint() === 'desktop';
  const { shadows } = useTheme();

  const login = useMutation({
    mutationFn: async ({ role: r, body }: LoginBody) => {
      const payload =
        r === 'admin'
          ? await auth.loginAdmin(body)
          : r === 'teacher'
            ? await auth.loginTeacher(body)
            : await auth.loginStudent(body);
      // Checked before signIn, which is what persists the session.
      await manager.signIn(requireDeploymentRole(payload, appConfig.lockedRole));
    },
  });

  if (resolution.source === 'unresolved') return <Redirect href="/join" />;
  if (resolution.source === 'platform') return <Redirect href={PLATFORM_LOGIN} />;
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

  const field = LOGIN_FIELDS[role];
  const roleWord = ROLE_LABEL[role].toLowerCase();
  const checkFields = () => {
    const built = buildLoginBody(role, identifier, password || 'x');
    const idErr = built.ok ? null : fieldError(role, built.error);
    const pwErr = password ? null : 'Enter your password.';
    return { idErr, pwErr };
  };
  const submit = () => {
    if (login.isPending) return;
    const errs = checkFields();
    setIdError(errs.idErr);
    setPwError(errs.pwErr);
    if (errs.idErr || errs.pwErr) return;
    const built = buildLoginBody(role, identifier, password);
    if (!built.ok) return;
    login.mutate(built.value);
  };
  const serverError = login.isError ? loginErrorMessage(login.error) : null;
  const hint = LOGIN_HINT[role];

  return (
    <AuthLayout
      testID="login-screen"
      title="Sign in"
      description={wide && !locked ? 'Choose who you are, then enter your details.' : undefined}
      top={
        <SchoolBrand
          logoUrl={branding.logoUrl}
          name={branding.displayName}
          host={resolution.host}
        />
      }
      footer={
        resolution.source === 'school-code' ? (
          <AuthFooterLink
            testID="login-switch-school"
            lead={locked ? 'Not you?' : 'Not your school?'}
            label={locked ? 'Use a different code' : 'Switch school'}
            onPress={() => void switchSchool()}
          />
        ) : null
      }
    >
      {locked ? (
        <SigningAs
          testID="login-role-locked"
          labelTestID={`login-role-locked-${locked}`}
          icon={ROLE_ICON[locked]}
          role={ROLE_LABEL[locked].toLowerCase()}
        />
      ) : (
        <View
          accessibilityRole="tablist"
          className="bg-muted flex-row gap-1 rounded-[14px] p-1"
          testID="login-role-tabs"
        >
          {loginRoles(null).map((r) => {
            const on = r === role;
            return (
              <Pressable
                key={r}
                accessibilityRole="tab"
                aria-selected={on}
                testID={`login-role-${r}`}
                onPress={() => {
                  setRole(r);
                  setIdentifier('');
                  setIdError(null);
                  setPwError(null);
                  login.reset();
                }}
                style={[{ flex: 1 }, on ? { boxShadow: shadows.sm } : null]}
                className={cn(
                  'h-11 flex-row items-center justify-center gap-1.5 rounded-[10px]',
                  on && 'bg-background',
                )}
              >
                <Icon icon={ROLE_ICON[r]} size={16} color={on ? 'foreground' : 'mutedForeground'} />
                <Text
                  size="sm"
                  weight={on ? 'semibold' : 'medium'}
                  color={on ? 'foreground' : 'mutedForeground'}
                >
                  {ROLE_LABEL[r]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <FormChain onSubmit={submit}>
        <View className="gap-1.5">
          <FieldLabel nativeID="login-id-label">{field.label}</FieldLabel>
          <Input
            testID="login-identifier"
            accessibilityLabel={field.label}
            size="lg"
            value={identifier}
            onChangeText={(v) => {
              setIdentifier(v);
              if (idError) setIdError(null);
            }}
            placeholder={field.placeholder}
            keyboardType={field.keyboardType}
            autoComplete={field.autoComplete}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={role === 'student' ? 6 : 254}
            invalid={!!idError}
          />
          {idError ? (
            <FieldError testID="login-identifier-error">{idError}</FieldError>
          ) : hint ? (
            <FieldHint>{hint}</FieldHint>
          ) : null}
        </View>
        <View className="gap-1.5">
          <FieldLabel
            nativeID="login-password-label"
            right={
              role !== 'admin' ? (
                <TextLink
                  testID="login-forgot"
                  label="Forgot password?"
                  onPress={() =>
                    router.push(
                      `/forgot-password?role=${role}${identifier.trim() ? `&id=${encodeURIComponent(identifier.trim())}` : ''}` as Href,
                    )
                  }
                />
              ) : null
            }
          >
            Password
          </FieldLabel>
          <PasswordInput
            testID="login-password"
            label="Password"
            size="lg"
            value={password}
            onChangeText={(v) => {
              setPassword(v);
              if (pwError) setPwError(null);
            }}
            autoCapitalize="none"
            invalid={!!pwError}
          />
          {pwError ? <FieldError testID="login-password-error">{pwError}</FieldError> : null}
        </View>
      </FormChain>
      {role === 'admin' ? (
        <Text size="sm" color="mutedForeground" className="text-center" testID="login-admin-reset">
          Forgot your admin password? The platform team can reset it.
        </Text>
      ) : null}
      {serverError ? <AuthAlert testID="login-error" message={serverError} /> : null}
      <Button
        testID="login-submit"
        size="lg"
        icon={login.isPending ? Loader2 : LogIn}
        label={login.isPending ? 'Signing in…' : `Sign in as ${roleWord}`}
        disabled={login.isPending}
        onPress={submit}
      />
    </AuthLayout>
  );
}

const ROLE_ICON: Record<AppRole, LucideIcon> = {
  admin: ShieldCheck,
  teacher: BookOpen,
  student: GraduationCap,
};

/** Grey line under the identifier field. */
const LOGIN_HINT: Record<AppRole, string | null> = {
  admin: null,
  teacher: 'The email your school has on file.',
  student: 'Your 6-digit login ID from the school.',
};

/** Field-level wording for the shared checks in login-form.ts. */
function fieldError(role: AppRole, message: string): string {
  if (role === 'teacher' && message === 'Enter a valid email address.') {
    return 'Enter a full email address, like you@example.com.';
  }
  if (message.endsWith('is required.'))
    return `Enter your ${LOGIN_FIELDS[role].label.toLowerCase()}.`;
  return message;
}
