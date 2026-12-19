/**
 * Forgot access details, for teachers (email) and students (login ID):
 *   1 Account  → send a 6-digit code
 *   2 Code     → six boxes, checked automatically on the last digit, resend after a cooldown
 *   3 Password → new password with show/hide, a live rules checklist and a "matches" check
 * then a success screen with a Sign in button. Every step can go back, keeps what was typed,
 * guards double taps, and explains failures in place (wrong code, expired code, rate limit,
 * offline). The identifier can arrive prefilled from the sign-in screen (`?id=`).
 */
import { useMutation } from '@tanstack/react-query';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import {
  AuthAlert,
  AuthFooterLink,
  AuthLayout,
  FieldError,
  FieldLabel,
  RoundIcon,
  RuleList,
  SchoolBrand,
  StepDots,
  TextLink,
} from '@/components/layout/AuthLayout';
import { Button } from '@/components/ui/Button';
import { FormChain } from '@/components/ui/form-chain';
import { Icon } from '@/components/ui/Icon';
import { Check, KeyRound, LogIn, Mail } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { OtpInput } from '@/components/ui/OtpInput';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Text } from '@/components/ui/Text';
import type { ResetRole, ResetStep } from '@/lib/api';
import { useApi } from '@/session/ApiProvider';
import { useTenant } from '@/tenant/TenantProvider';
import {
  buildResetBody,
  checkIdentifier,
  cleanCode,
  isCodeRejected,
  maskIdentifier,
  MIN_NEW_PASSWORD,
  passwordProblem,
  RESEND_SECONDS,
  RESET_IDENTIFIER,
  resetErrorMessage,
  secondsLeft,
  stepNumber,
  type FlowStep,
} from './password-reset';

const TITLE: Record<FlowStep, string> = {
  request: 'Reset your password',
  code: 'Enter the code',
  password: 'Choose a new password',
  done: 'Password changed',
};

const STEP_LABELS = ['Account', 'Code', 'New password'] as const;

/** The server's rules as a live checklist (same checks as passwordRulesProblem). */
const newPasswordRules = (pw: string) => [
  { label: `At least ${MIN_NEW_PASSWORD} characters`, ok: pw.length >= MIN_NEW_PASSWORD },
  { label: 'An uppercase and a lowercase letter', ok: /[A-Z]/.test(pw) && /[a-z]/.test(pw) },
  { label: 'A number', ok: /\d/.test(pw) },
];

/** "0:42" for the resend countdown. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export default function ForgotPasswordScreen() {
  const { auth } = useApi();
  const router = useRouter();
  const { resolution, branding } = useTenant();
  const { role: roleParam, id: idParam } = useLocalSearchParams<{ role?: string; id?: string }>();
  const role: ResetRole | null =
    roleParam === 'teacher' || roleParam === 'student' ? roleParam : null;

  const [step, setStep] = useState<FlowStep>('request');
  const [identifier, setIdentifier] = useState(typeof idParam === 'string' ? idParam : '');
  const [code, setCode] = useState('');
  const [codeKey, setCodeKey] = useState(0); // remounts the code boxes to refocus after an error
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [codeDead, setCodeDead] = useState(false);
  const [codeRejected, setCodeRejected] = useState(false); // code step: wrong or expired code
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const busy = useRef(false); // synchronous double-tap guard

  const call = useMutation({
    mutationFn: ({ at, body }: { at: ResetStep; body: Record<string, string> }) =>
      auth.passwordReset(role!, at, body),
  });

  // Tick once a second while the resend cooldown can still be running.
  useEffect(() => {
    if (step !== 'code') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [step]);

  if (resolution.source === 'unresolved') return <Redirect href="/join" />;
  if (!role) return <Redirect href="/login" />;
  const field = RESET_IDENTIFIER[role];
  const left = secondsLeft(resendAt, now);
  const working = call.isPending;

  const run = async (
    at: ResetStep,
    form: { identifier: string; code: string; newPassword: string; confirm: string },
  ) => {
    if (busy.current) return null;
    const built = buildResetBody(role, at, form);
    if (!built.ok) {
      setError(built.error);
      return null;
    }
    busy.current = true;
    setError(null);
    try {
      return { data: await call.mutateAsync({ at, body: built.body }) };
    } catch (e) {
      return { error: e };
    } finally {
      busy.current = false;
    }
  };
  const form = { identifier, code, newPassword: password, confirm };

  const sendCode = async (resend = false) => {
    const r = await run('request', form);
    if (!r) return;
    if ('error' in r) {
      setError(resetErrorMessage(r.error));
      // A rate limit also means "wait": start the cooldown so the button explains itself.
      if (step === 'code') setResendAt(Date.now() + RESEND_SECONDS * 1000);
      return;
    }
    const id = checkIdentifier(role, identifier);
    if (id.ok) setIdentifier(id.value);
    setCode('');
    setCodeKey((k) => k + 1);
    setCodeDead(false);
    setCodeRejected(false);
    setResendAt(Date.now() + RESEND_SECONDS * 1000);
    setNow(Date.now());
    setNotice(resend ? 'A new code is on its way.' : (r.data?.message ?? null));
    setStep('code');
  };

  const checkCode = async (value: string) => {
    const r = await run('check-code', { ...form, code: value });
    if (!r) return;
    if ('error' in r) {
      const rejected = isCodeRejected(r.error);
      setCodeRejected(rejected);
      setError(
        rejected
          ? `${resetErrorMessage(r.error)} Check the digits or send a new code.`
          : resetErrorMessage(r.error),
      );
      setCode('');
      setCodeKey((k) => k + 1);
      return;
    }
    setNotice(null);
    setStep('password');
  };

  const savePassword = async () => {
    const r = await run('verify', form);
    if (!r) return;
    if ('error' in r) {
      if (isCodeRejected(r.error)) setCodeDead(true);
      setError(resetErrorMessage(r.error));
      return;
    }
    setPassword('');
    setConfirm('');
    setStep('done');
  };

  const startOver = () => {
    setError(null);
    setNotice(null);
    setCode('');
    setPassword('');
    setConfirm('');
    setCodeDead(false);
    setCodeRejected(false);
    setStep('request');
  };

  const pwProblem = passwordProblem(password, confirm);
  const mismatch = confirm.length > 0 && password !== confirm;
  const idWord = field.label.toLowerCase();
  const DESCRIPTION: Record<FlowStep, string> = {
    request: `We will send a 6-digit code to ${role === 'teacher' ? 'the email your school has on file' : 'reset the password for this login ID'}.`,
    code: `We sent a 6-digit code for ${maskIdentifier(role, identifier)}. It is checked as soon as you type the last digit.`,
    password: 'Code checked. Choose a new password.',
    done: 'Sign in with your new password.',
  };

  return (
    <AuthLayout
      title={TITLE[step]}
      description={DESCRIPTION[step]}
      top={
        <SchoolBrand
          logoUrl={branding.logoUrl}
          name={branding.displayName}
          host={resolution.host}
        />
      }
      topOnPhone={false}
      header={
        step === 'done' ? (
          <RoundIcon icon={Check} size={72} />
        ) : (
          <StepDots labels={STEP_LABELS} current={stepNumber(step)} />
        )
      }
      footer={
        step === 'done' ? null : (
          <AuthFooterLink label="Back to sign in" onPress={() => router.replace('/login')} />
        )
      }
    >
      {step === 'request' ? (
        <FormChain onSubmit={() => void sendCode()}>
          <View className="gap-1.5">
            <FieldLabel nativeID="reset-id-label">{field.label}</FieldLabel>
            <Input
              accessibilityLabel={field.label}
              size="lg"
              value={identifier}
              onChangeText={(v) => {
                setIdentifier(role === 'student' ? v.replace(/\D/g, '').slice(0, 6) : v);
                setError(null);
              }}
              placeholder={field.placeholder}
              kind={role === 'student' ? 'number' : 'email'}
              autoFocus
              maxLength={role === 'student' ? 6 : 254}
            />
          </View>
          {error ? <AuthAlert message={error} /> : null}
          <Button
            size="lg"
            icon={Mail}
            label={working ? 'Sending…' : 'Send code'}
            disabled={working}
            onPress={() => void sendCode()}
          />
        </FormChain>
      ) : null}

      {step === 'code' ? (
        <View className="gap-4">
          {notice ? (
            <Text size="sm" weight="medium" className="text-center" testID="reset-notice">
              {notice}
            </Text>
          ) : null}
          <OtpInput
            key={codeKey}
            value={code}
            onChange={(v) => {
              setCode(cleanCode(v));
              if (error) setError(null);
            }}
            onComplete={(v) => void checkCode(v)}
            disabled={working}
            invalid={!!error}
            autoFocus
          />
          {working ? (
            <Text size="sm" color="mutedForeground" className="text-center" testID="reset-checking">
              Checking the code…
            </Text>
          ) : null}
          {error ? <AuthAlert message={error} /> : null}
          {codeRejected ? (
            <Button
              size="lg"
              icon={Mail}
              label={left > 0 ? `Send a new code in ${clock(left)}` : 'Send a new code'}
              disabled={left > 0 || working}
              onPress={() => void sendCode(true)}
            />
          ) : null}
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            {codeRejected ? (
              <View />
            ) : left > 0 ? (
              <Text size="sm" color="mutedForeground" className="tabular-nums">
                {`Resend code in ${clock(left)}`}
              </Text>
            ) : (
              <TextLink
                label="Resend code"
                disabled={working}
                onPress={() => void sendCode(true)}
              />
            )}
            <TextLink label={`Change ${idWord}`} disabled={working} onPress={startOver} />
          </View>
        </View>
      ) : null}

      {step === 'password' ? (
        <FormChain onSubmit={() => void savePassword()}>
          <View className="gap-1.5">
            <FieldLabel nativeID="reset-new-label">New password</FieldLabel>
            <PasswordInput
              kind="new-password"
              label="New password"
              size="lg"
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                setError(null);
              }}
              shown={showPw}
              onToggleShown={() => setShowPw((s) => !s)}
              autoCapitalize="none"
              autoFocus
            />
          </View>
          <RuleList rules={newPasswordRules(password)} />
          <View className="gap-1.5">
            <FieldLabel nativeID="reset-confirm-label">Confirm password</FieldLabel>
            <PasswordInput
              kind="new-password"
              label="Confirm password"
              size="lg"
              value={confirm}
              onChangeText={(v) => {
                setConfirm(v);
                setError(null);
              }}
              shown={showPw}
              onToggleShown={() => setShowPw((s) => !s)}
              autoCapitalize="none"
              invalid={mismatch}
            />
            {mismatch ? (
              <FieldError testID="reset-mismatch">The two passwords do not match.</FieldError>
            ) : confirm.length > 0 ? (
              <View className="flex-row items-center gap-1.5">
                <Icon icon={Check} size={14} color="foreground" strokeWidth={2.5} />
                <Text size="sm">Passwords match</Text>
              </View>
            ) : null}
          </View>
          {error ? <AuthAlert message={error} /> : null}
          {codeDead ? (
            <Button variant="outline" size="lg" label="Request a new code" onPress={startOver} />
          ) : null}
          <Button
            size="lg"
            icon={KeyRound}
            label={working ? 'Saving…' : 'Save new password'}
            disabled={working || pwProblem !== null}
            onPress={() => void savePassword()}
          />
        </FormChain>
      ) : null}

      {step === 'done' ? (
        <Button
          testID="reset-done"
          size="lg"
          icon={LogIn}
          label="Sign in"
          href="/login"
          onPress={() => router.replace('/login')}
        />
      ) : null}
    </AuthLayout>
  );
}
