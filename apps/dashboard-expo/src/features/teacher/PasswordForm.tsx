/** Change password: a dialog on wide screens, its own step with a docked button on phones. */
import { useState } from 'react';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Check, Minus } from '@/components/ui/icons';
import { PasswordInput } from '@/components/ui/PasswordInput';
import { Text } from '@/components/ui/Text';
import { mutationErrorMessage } from '@/features/admin/errors';
import { FinanceDialog, FootBar, Note } from '@/features/finance/kit';
import { useStepBack } from '@/hooks/useStepBack';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { useApi } from '@/session/ApiProvider';
import { passwordFormError, passwordRules, type PasswordForm as Form } from './password';

const EMPTY: Form = { currentPassword: '', newPassword: '', confirmPassword: '' };

function usePasswordForm(onDone: () => void) {
  const { teacherSelf } = useApi();
  const [form, setForm] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = passwordFormError(form) === null;
  const set = (k: keyof Form) => (v: string) => {
    setError(null);
    setForm((f) => ({ ...f, [k]: v }));
  };
  const reset = () => {
    setForm(EMPTY);
    setError(null);
  };
  const submit = async () => {
    if (!ready || saving) return;
    setSaving(true);
    setError(null);
    try {
      await teacherSelf.changePassword({
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      reset();
      onDone();
    } catch (e) {
      setError(mutationErrorMessage(e, 'Couldn’t change the password. Try again.'));
    } finally {
      setSaving(false);
    }
  };
  return { form, set, reset, saving, error, ready, submit };
}

type FormState = ReturnType<typeof usePasswordForm>;

function PasswordField({
  id,
  label,
  f,
  error,
}: {
  id: keyof Form;
  label: string;
  f: FormState;
  error?: string | null;
}) {
  return (
    <View className="gap-1.5">
      <Text weight="semibold" className="text-[13px] leading-[18px] text-slate-700">
        {label}
      </Text>
      <PasswordInput
        label={label}
        kind={id === 'currentPassword' ? 'password' : 'new-password'}
        value={f.form[id]}
        onChangeText={f.set(id)}
        invalid={!!error}
        editable={!f.saving}
        testID={id}
      />
      {error ? (
        <Text accessibilityRole="alert" className="text-[13px] leading-[18px] text-red-700">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Fields({ f }: { f: FormState }) {
  // The server's only answer about a field is a wrong current password.
  const wrong = f.error && /current password/i.test(f.error) ? f.error : null;
  const mismatch = !!f.form.confirmPassword && f.form.newPassword !== f.form.confirmPassword;
  return (
    <>
      {f.error && !wrong ? <Note tone="error" text={f.error} testID="password-error" /> : null}
      <PasswordField
        id="currentPassword"
        label="Current password"
        f={f}
        error={wrong ? 'That isn’t your current password.' : null}
      />
      <PasswordField id="newPassword" label="New password" f={f} />
      <View className="gap-1.5 rounded-[10px] bg-slate-100 px-3.5 py-3" testID="password-rules">
        {passwordRules(f.form.newPassword).map((r) => (
          <View
            key={r.label}
            className="flex-row items-center gap-2"
            accessible
            accessibilityLabel={`${r.label}: ${r.met ? 'done' : 'not yet'}`}
          >
            <Icon icon={r.met ? Check : Minus} size={16} rawColor={r.met ? '#007a55' : '#94a3b8'} />
            <Text
              className={cn('text-[14px] leading-5', r.met ? 'text-emerald-800' : 'text-slate-500')}
            >
              {r.label}
            </Text>
          </View>
        ))}
      </View>
      <PasswordField
        id="confirmPassword"
        label="New password again"
        f={f}
        error={mismatch ? 'The two new passwords don’t match yet.' : null}
      />
    </>
  );
}

export function PasswordDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const f = usePasswordForm(onDone);
  const close = () => {
    f.reset();
    onClose();
  };
  return (
    <FinanceDialog
      open={open}
      onClose={close}
      busy={f.saving}
      width={480}
      title="Change password"
      testID="password-dialog"
      footer={
        <>
          <Button variant="outline" label="Cancel" disabled={f.saving} onPress={close} />
          <Button
            label={f.saving ? 'Changing…' : 'Change password'}
            disabled={!f.ready || f.saving}
            onPress={() => void f.submit()}
            testID="change-password"
          />
        </>
      }
    >
      <Fields f={f} />
    </FinanceDialog>
  );
}

export function PhonePassword({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const f = usePasswordForm(onDone);
  useStepBack(onBack);
  return (
    <PageLayout
      title="Change password"
      hideHeader
      dockFooter
      footer={
        <FootBar>
          <Button
            size="lg"
            label={f.saving ? 'Changing…' : 'Change password'}
            disabled={!f.ready || f.saving}
            onPress={() => void f.submit()}
            testID="change-password"
          />
        </FootBar>
      }
    >
      <NavbarSlot
        back={{ label: 'My profile', onPress: onBack }}
        heading={{ title: 'Change password' }}
        hideTabs
      />
      <View className="gap-5">
        <Fields f={f} />
      </View>
    </PageLayout>
  );
}
