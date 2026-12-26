/**
 * A school's admin accounts (SchoolManagement.tsx "Admins" tab): list, delete, add.
 * GET/POST/DELETE /api/platform/schools/:schoolId/admins. Add and delete are confirmed and
 * single-flight; the server validates addAdminSchema again.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Plus, Trash2, UserCog } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { PasswordInput as SharedPasswordInput } from '@/components/ui/PasswordInput';
import { LoadingState } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { useToast } from '@/components/ui/Toast';
import { mutationErrorMessage } from '@/features/admin/errors';
import { cn } from '@/lib/utils';
import { Card, Grid } from './kit';
import { usePlatformApi } from '@/session/ApiProvider';
import { validateAdminForm, type FieldErrors } from './model';
import { platformSchemas } from './schemas';
import { usePlatformKey, type useConfirmGate } from './ui';

export function AdminsPanel({
  schoolId,
  schoolName,
  confirm,
}: {
  schoolId: number;
  schoolName: string;
  confirm: ReturnType<typeof useConfirmGate>;
}) {
  const platform = usePlatformApi();
  const key = usePlatformKey();
  const queryClient = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: key('admins', schoolId),
    queryFn: ({ signal }) => platform.listAdmins(schoolId, signal),
  });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const admins = q.data ?? [];
  const busy = confirm.gate.busy;
  const reload = () => queryClient.invalidateQueries({ queryKey: key('admins', schoolId) });

  const add = () => {
    const v = validateAdminForm({ username, password }, platformSchemas);
    if (!v.ok) {
      setErrors(v.errors);
      return;
    }
    setErrors({});
    const body = v.value;
    confirm.ask(
      {
        title: 'Add school admin?',
        message: `"${body.username}" will be able to sign in to ${schoolName} with full admin rights.`,
        confirmLabel: 'Add admin',
        tone: 'default',
      },
      async () => {
        try {
          await platform.addAdmin(schoolId, body);
          toast.success('Admin added successfully');
          setUsername('');
          setPassword('');
          await reload();
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Failed to add admin'));
        }
      },
    );
  };

  const remove = (admin: { id: number; username: string }) =>
    confirm.ask(
      {
        title: 'Delete admin?',
        message: `Delete admin "${admin.username}" from ${schoolName}? They can no longer sign in.`,
        confirmLabel: 'Delete Admin',
        tone: 'destructive',
      },
      async () => {
        try {
          await platform.deleteAdmin(schoolId, admin.id);
          toast.success('Admin deleted');
          await reload();
        } catch (e) {
          toast.error(mutationErrorMessage(e, 'Failed to delete admin'));
        }
      },
    );

  return (
    <View className="gap-5" testID="platform-admins">
      <Card
        title="Admins"
        sub={
          q.isLoading
            ? 'Loading…'
            : `${admins.length} ${admins.length === 1 ? 'person' : 'people'} can sign in to this school`
        }
        flush
      >
        {q.isLoading ? (
          <LoadingState label="Loading admins…" />
        ) : admins.length === 0 ? (
          <Text className="px-5 py-6 text-[14px] text-slate-500">
            {q.isError ? "Couldn't load this school's admins." : 'No admins for this school yet.'}
          </Text>
        ) : (
          admins.map((a, i) => (
            <View
              key={a.id}
              testID={`admin-row-${a.id}`}
              className={cn(
                'h-16 flex-row items-center gap-3 px-5',
                i > 0 && 'border-t border-slate-100',
              )}
            >
              <View className="h-9 w-9 items-center justify-center rounded-full bg-slate-100">
                <Icon icon={UserCog} size={16} rawColor="#475569" />
              </View>
              <View className="min-w-0 flex-1">
                <Text weight="semibold" numberOfLines={1} className="text-[15px]">
                  {a.username}
                </Text>
                <Text className="text-[13px] capitalize text-slate-500">{a.role}</Text>
              </View>
              <Button
                variant="outline-red"
                icon={Trash2}
                label="Remove"
                disabled={busy}
                onPress={() => remove(a)}
              />
            </View>
          ))
        )}
      </Card>
      <Card title="Add an admin">
        <Grid cols={3}>
          <Field label="Username" error={errors.username}>
            <Input
              value={username}
              onChangeText={setUsername}
              placeholder="e.g. office.school"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              accessibilityLabel="Username"
            />
          </Field>
          <Field label="Password" error={errors.password}>
            <PasswordInput
              value={password}
              onChangeText={setPassword}
              show={show}
              onToggle={() => setShow((v) => !v)}
              placeholder="At least 6 characters"
            />
          </Field>
          {/* 26px: a field's label and its gap, so the button lines up with the inputs. */}
          <View className="justify-start sm:pt-[26px]">
            <Button
              icon={Plus}
              label={busy ? 'Adding…' : 'Add admin'}
              disabled={busy || q.isLoading}
              onPress={add}
            />
          </View>
        </Grid>
        <Text className="mt-3 text-[13px] leading-5 text-slate-500">
          Usernames use letters, numbers and dots. The admin can change the password after signing
          in.
        </Text>
      </Card>
    </View>
  );
}

export function PasswordInput({
  value,
  onChangeText,
  show,
  onToggle,
  placeholder,
  label = 'Password',
}: {
  value: string;
  onChangeText: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <SharedPasswordInput
      label={label}
      value={value}
      onChangeText={onChangeText}
      shown={show}
      onToggleShown={onToggle}
      placeholder={placeholder}
      kind="new-password"
    />
  );
}
