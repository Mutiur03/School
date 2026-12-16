/**
 * The student confirm pop-ups (mockup "Student form and pop-ups", boards Delete, Delete many,
 * New password, Password ready, New passwords, Give TC): a 48px icon tile, the question as the
 * title, one sentence on what happens, and the main button on top on phones. Delete points to a
 * TC instead; the password ones end on a "ready" state with the new password to copy (web) or
 * share (phones and tablets), and the name of the saved Excel sheet.
 */
import { useEffect, useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Icon } from '@/components/ui/Icon';
import {
  AlertCircle,
  Check,
  Copy,
  FileCheck,
  FileText,
  KeyRound,
  Share2,
  Trash2,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { IconTile, NamesList, type NameLine } from './parts';

const n = (x: number) => x.toLocaleString('en-US');
const students = (x: number) => `${n(x)} ${x === 1 ? 'student' : 'students'}`;

export function Confirm({
  open,
  onClose,
  busy,
  tile,
  title,
  description,
  primary,
  onPrimary,
  danger,
  secondary = 'Cancel',
  onSecondary,
  children,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  busy?: boolean;
  tile: React.ReactNode;
  title: string;
  description: string;
  primary: string;
  onPrimary: () => void;
  danger?: boolean;
  /** null = only the main button (the "ready" states). */
  secondary?: string | null;
  /** What the second button does; closes by default. */
  onSecondary?: () => void;
  children?: React.ReactNode;
  testID?: string;
}) {
  return (
    <Dialog
      open={open}
      onClose={() => (busy ? undefined : onClose())}
      title={title}
      description={description}
      leading={tile}
      size="md"
      testID={testID}
      footer={
        <>
          {secondary ? (
            <Button
              variant="outline"
              size="lg"
              label={secondary}
              onPress={onSecondary ?? onClose}
              disabled={busy}
            />
          ) : null}
          <Button
            size="lg"
            variant={danger ? 'destructive' : 'default'}
            label={primary}
            onPress={onPrimary}
            disabled={busy}
            testID={testID ? `${testID}-confirm` : undefined}
          />
        </>
      }
    >
      {children ?? <View />}
    </Dialog>
  );
}

export function DeleteStudentPopup({
  name,
  open,
  busy,
  onClose,
  onConfirm,
  onTc,
}: {
  name: string;
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** Present while the student is still studying. */
  onTc?: () => void;
}) {
  return (
    <Confirm
      open={open}
      onClose={onClose}
      busy={busy}
      tile={<IconTile icon={Trash2} tone="red" />}
      title={`Delete ${name}?`}
      description="The profile, attendance and results are removed for good. This can’t be undone."
      primary={busy ? 'Deleting…' : 'Delete student'}
      onPrimary={onConfirm}
      danger
      testID="student-delete"
    >
      {onTc ? (
        <View className="flex-row flex-wrap items-center gap-3 rounded-[14px] border border-slate-200 bg-slate-50 px-3.5 py-3">
          <Text className="min-w-[180px] flex-1 text-sm leading-5 text-slate-600">
            <Text weight="semibold" className="text-sm text-slate-900">
              Leaving the school?
            </Text>{' '}
            Give a TC instead, so the records stay.
          </Text>
          <Button
            variant="outline"
            label="Give TC instead"
            onPress={onTc}
            disabled={busy}
            testID="student-delete-tc"
          />
        </View>
      ) : null}
    </Confirm>
  );
}

export function DeleteManyPopup({
  open,
  busy,
  count,
  names,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  count: number;
  names: readonly NameLine[];
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Confirm
      open={open}
      onClose={onClose}
      busy={busy}
      tile={<IconTile icon={Trash2} tone="red" />}
      title={`Delete ${students(count)}?`}
      description="Their profiles, attendance and results are removed for good. This can’t be undone."
      primary={busy ? 'Deleting…' : `Delete ${students(count)}`}
      onPrimary={onConfirm}
      danger
      testID="student-delete-many"
    >
      {names.length ? <NamesList names={names} total={count} /> : null}
    </Confirm>
  );
}

/** "Also saved as new_password_….xlsx" with a green sheet icon (red alert when not saved). */
export function SavedLine({ ok, text }: { ok: boolean; text: string }) {
  return (
    <View className="flex-row items-center gap-2.5">
      <Icon icon={ok ? FileCheck : AlertCircle} size={18} rawColor={ok ? '#007a55' : '#c10007'} />
      <Text className="flex-1 text-sm leading-5 text-slate-600">{text}</Text>
    </View>
  );
}

/** Copy on web, Share elsewhere. */
export function useCopy(text: string | null) {
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [text]);
  const web = Platform.OS === 'web';
  const run = async () => {
    if (!text) return;
    if (web) {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      } catch {
        setCopied(false);
      }
      return;
    }
    await Share.share({ message: text }).catch(() => undefined);
  };
  return {
    run,
    label: web ? (copied ? 'Copied' : 'Copy') : 'Share',
    icon: web ? (copied ? Check : Copy) : Share2,
  };
}

export type PasswordResult = {
  loginId: string;
  password: string | null;
  /** Saved sheet name, or null when this device couldn't save it. */
  saved: string | null;
};

export function PasswordPopup({
  name,
  open,
  busy,
  done,
  onClose,
  onConfirm,
}: {
  name: string;
  open: boolean;
  busy: boolean;
  done: PasswordResult | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const copy = useCopy(
    done?.password ? `Login ID: ${done.loginId}\nPassword: ${done.password}` : null,
  );
  if (done)
    return (
      <Confirm
        open={open}
        onClose={onClose}
        tile={<IconTile icon={Check} tone="green" />}
        title="New password ready"
        description="The old password no longer works."
        primary="Done"
        onPrimary={onClose}
        secondary={null}
        testID="student-password-done"
      >
        <View className="gap-2.5">
          {done.password ? (
            <View className="overflow-hidden rounded-[14px] border border-slate-200">
              <View className="min-h-12 flex-row items-center justify-between gap-3 border-b border-slate-100 px-3.5">
                <Text className="text-sm text-slate-500">Login ID</Text>
                <Text weight="semibold" selectable tabular className="text-base">
                  {done.loginId}
                </Text>
              </View>
              <View className="min-h-14 flex-row items-center justify-between gap-3 pl-3.5 pr-1.5">
                <Text className="text-sm text-slate-500">New password</Text>
                <View className="flex-row items-center gap-1">
                  <Text
                    weight="semibold"
                    selectable
                    className="font-mono text-lg tracking-wide"
                    testID="student-password-value"
                  >
                    {done.password}
                  </Text>
                  <Button
                    variant="ghost"
                    icon={copy.icon}
                    label={copy.label}
                    onPress={() => void copy.run()}
                    className="px-2.5"
                    testID="student-password-copy"
                  />
                </View>
              </View>
            </View>
          ) : null}
          <SavedLine
            ok={!!done.saved}
            text={
              done.saved
                ? `Also saved as ${done.saved}`
                : done.password
                  ? 'This device couldn’t save the Excel sheet, so note the password now.'
                  : 'This device couldn’t save the Excel sheet. Make a new password again to see it.'
            }
          />
        </View>
      </Confirm>
    );
  return (
    <Confirm
      open={open}
      onClose={onClose}
      busy={busy}
      tile={<IconTile icon={KeyRound} tone="slate" />}
      title={`New password for ${name}?`}
      description="The old password stops working right away. You’ll see the new one next, and it’s saved in an Excel sheet too."
      primary={busy ? 'Making…' : 'Make new password'}
      onPrimary={onConfirm}
      testID="student-password"
    />
  );
}

export function PasswordsManyPopup({
  open,
  busy,
  count,
  names,
  done,
  onClose,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  count: number;
  names: readonly NameLine[];
  /** Saved sheet name ('' when the device couldn't save it), or null before. */
  done: { count: number; saved: string | null } | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  if (done)
    return (
      <Confirm
        open={open}
        onClose={onClose}
        tile={<IconTile icon={Check} tone="green" />}
        title={`${n(done.count)} new ${done.count === 1 ? 'password' : 'passwords'} ready`}
        description={
          done.count === 1
            ? 'The old password no longer works.'
            : 'Their old passwords no longer work.'
        }
        primary="Done"
        onPrimary={onClose}
        secondary={null}
        testID="student-passwords-done"
      >
        <SavedLine
          ok={!!done.saved}
          text={
            done.saved
              ? `Saved as ${done.saved}, with name, login ID and password`
              : 'This device couldn’t save the Excel sheet. Make new passwords again to get it.'
          }
        />
      </Confirm>
    );
  return (
    <Confirm
      open={open}
      onClose={onClose}
      busy={busy}
      tile={<IconTile icon={KeyRound} tone="slate" />}
      title={`New passwords for ${students(count)}?`}
      description="Their old passwords stop working right away. The new ones are saved in one Excel sheet."
      primary={busy ? 'Making…' : `Make ${n(count)} new ${count === 1 ? 'password' : 'passwords'}`}
      onPrimary={onConfirm}
      testID="student-passwords"
    >
      {names.length ? <NamesList names={names} total={count} /> : null}
    </Confirm>
  );
}

export function GiveTcPopup({
  name,
  open,
  busy,
  onClose,
  onConfirm,
}: {
  name: string;
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Confirm
      open={open}
      onClose={onClose}
      busy={busy}
      tile={<IconTile icon={FileText} tone="amber" />}
      title={`Give ${name} a TC?`}
      description="The student moves to Left, attendance stops and signing in is turned off. The records stay, and you can bring the student back later."
      primary={busy ? 'Giving TC…' : 'Give TC'}
      onPrimary={onConfirm}
      testID="student-tc"
    />
  );
}
