/**
 * The teacher confirm pop-ups (mockup "Teacher form and pop-ups"): Added (email and password
 * once), Leave without saving, Remove (with the class teacher warning), New password and its
 * ready state, New passwords for several and their saved sheet, and Teachers added after an
 * import. Each has the 48px icon tile, the question as the title and one sentence on what
 * happens.
 */
import { Platform, Pressable, View } from 'react-native';
import { AlertCircle, Check, KeyRound, UserMinus } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { Confirm, SavedLine, useCopy } from '@/features/students/popups/ConfirmPopups';
import { IconTile } from '@/features/students/popups/parts';
import { cn } from '@/lib/utils';
import type { TeacherCredential } from '@/lib/api';
import { initials, teachersText } from '../model';

const n = (x: number) => x.toLocaleString('en-US');
const phoneSized = () => Platform.OS !== 'web';

export interface TeacherNameLine {
  id: number;
  name: string;
  /** Class ("Ten A") or designation. */
  place: string;
}

/** Up to five names with a round initial and their place, then "and 12 more". */
export function TeacherNames({
  names,
  total,
}: {
  names: readonly TeacherNameLine[];
  total: number;
}) {
  const shown = names.slice(0, 5);
  const more = total - shown.length;
  return (
    <View className="overflow-hidden rounded-[14px] border border-slate-200">
      {shown.map((s, k) => (
        <View
          key={s.id}
          className={cn(
            'min-h-[52px] flex-row items-center gap-3 px-3.5 py-1.5',
            k > 0 && 'border-t border-slate-100',
          )}
        >
          <View className="h-8 w-8 items-center justify-center rounded-full bg-slate-100">
            <Text weight="semibold" className="text-[13px] text-slate-600">
              {initials(s.name)}
            </Text>
          </View>
          <Text weight="medium" numberOfLines={1} className="min-w-0 flex-1 text-[15px]">
            {s.name}
          </Text>
          <Text numberOfLines={1} className="max-w-[45%] text-[13px] text-slate-500">
            {s.place}
          </Text>
        </View>
      ))}
      {more > 0 ? (
        <View className="justify-center border-t border-slate-100 bg-slate-50 px-3.5 py-2.5">
          <Text className="text-[13px] text-slate-500">and {n(more)} more</Text>
        </View>
      ) : null}
    </View>
  );
}

/** "Signs in with" and "Password" with Copy (web) or Share. */
function CredentialBox({ c, testID }: { c: TeacherCredential; testID: string }) {
  const copy = useCopy(`Email: ${c.email}\nPassword: ${c.password}`);
  return (
    <View className="overflow-hidden rounded-[14px] border border-slate-200">
      <View className="min-h-12 flex-row items-center justify-between gap-3 border-b border-slate-100 px-3.5">
        <Text className="text-sm text-slate-500">Signs in with</Text>
        <Text weight="semibold" selectable className="min-w-0 shrink text-right text-[15px]">
          {c.email}
        </Text>
      </View>
      <View className="min-h-14 flex-row items-center justify-between gap-3 pl-3.5 pr-1.5">
        <Text className="text-sm text-slate-500">Password</Text>
        <View className="flex-row items-center gap-1">
          <Text
            weight="semibold"
            selectable
            className="font-mono text-lg tracking-wide"
            testID={`${testID}-value`}
          >
            {c.password}
          </Text>
          <Pressable
            testID={`${testID}-copy`}
            accessibilityRole="button"
            onPress={() => void copy.run()}
            className="min-h-10 justify-center rounded-[10px] px-2.5 active:opacity-70"
          >
            <Text weight="semibold" className="text-sm text-[#1d4ed8]">
              {copy.label}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** Share button text for the "ready" states on phones and tablets. */
const shareText = (c: TeacherCredential) => `Email: ${c.email}\nPassword: ${c.password}`;

export function AddedPopup({
  done,
  wide,
  onClose,
  onAnother,
}: {
  done: TeacherCredential | null;
  wide: boolean;
  onClose: () => void;
  onAnother: () => void;
}) {
  const share = useCopy(done ? shareText(done) : null);
  const native = phoneSized();
  return (
    <Confirm
      open={done !== null}
      onClose={onClose}
      tile={<IconTile icon={Check} tone="green" />}
      title={done ? `${done.name} added` : ''}
      description="Give them this email and password to sign in."
      primary="Done"
      onPrimary={onClose}
      secondary={wide ? 'Add another teacher' : native ? 'Share' : null}
      onSecondary={wide ? onAnother : () => void share.run()}
      testID="teacher-added"
    >
      {done ? (
        <View className="gap-3.5">
          <CredentialBox c={done} testID="teacher-added-password" />
          <Text className="text-sm leading-5 text-slate-600">
            You see this password only now. If it gets lost, make a new one from their profile.
          </Text>
        </View>
      ) : null}
    </Confirm>
  );
}

export function DiscardPopup({
  name,
  open,
  onKeep,
  onLeave,
}: {
  /** null while adding. */
  name: string | null;
  open: boolean;
  onKeep: () => void;
  onLeave: () => void;
}) {
  return (
    <Confirm
      open={open}
      onClose={onKeep}
      tile={<IconTile icon={AlertCircle} tone="amber" />}
      title="Leave without saving?"
      description={
        name ? `Your changes to ${name}’s details will be lost.` : 'The new teacher won’t be added.'
      }
      primary="Leave without saving"
      onPrimary={onLeave}
      danger
      secondary="Keep editing"
      testID="teacher-discard"
    />
  );
}

export function RemovePopup({
  name,
  place,
  year,
  open,
  busy,
  onClose,
  onConfirm,
  onChangeFirst,
}: {
  name: string;
  /** "Ten A" when they are a class teacher this year. */
  place: string | null;
  year: number;
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
  onChangeFirst: () => void;
}) {
  return (
    <Confirm
      open={open}
      onClose={onClose}
      busy={busy}
      tile={<IconTile icon={UserMinus} tone="red" />}
      title={`Remove ${name}?`}
      description="They leave the teacher list and can no longer sign in. Their past records stay."
      primary={busy ? 'Removing…' : place ? 'Remove anyway' : 'Remove teacher'}
      onPrimary={onConfirm}
      danger
      testID="teacher-remove"
    >
      {place ? (
        <View
          accessibilityRole="alert"
          className="gap-2.5 rounded-[14px] border border-[#fee685] bg-amber-50 px-3.5 py-3"
        >
          <Text className="text-sm leading-5 text-[#7b3306]">
            {`${name} is class teacher of ${place} for ${year}. ${place} will have no class teacher until you choose someone.`}
          </Text>
          <Pressable
            testID="teacher-remove-change-first"
            accessibilityRole="button"
            disabled={busy}
            onPress={onChangeFirst}
            className="min-h-10 justify-center self-start rounded-[12px] border border-[#fcd34d] bg-white px-3.5 active:opacity-80"
          >
            <Text weight="semibold" className="text-sm text-[#7b3306]">
              Change class teacher first
            </Text>
          </Pressable>
        </View>
      ) : null}
    </Confirm>
  );
}

export function PasswordOnePopup({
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
  done: TeacherCredential | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const share = useCopy(done ? shareText(done) : null);
  if (done)
    return (
      <Confirm
        open={open}
        onClose={onClose}
        tile={<IconTile icon={Check} tone="green" />}
        title="New password ready"
        description={`${name}’s old password no longer works.`}
        primary="Done"
        onPrimary={onClose}
        secondary={phoneSized() ? 'Share' : null}
        onSecondary={() => void share.run()}
        testID="teacher-password-done"
      >
        <View className="gap-3.5">
          <CredentialBox c={done} testID="teacher-password" />
          <Text className="text-sm leading-5 text-slate-600">
            {`You see this password only now. Give it to ${name} in person or by phone.`}
          </Text>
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
      description="Their old password stops working right away. You see the new one on the next screen."
      primary={busy ? 'Making…' : 'Make new password'}
      onPrimary={onConfirm}
      testID="teacher-password-confirm"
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
  names: readonly TeacherNameLine[];
  /** Saved sheet name, or null when this device couldn't save it. */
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
        testID="teacher-passwords-done"
      >
        <SavedLine
          ok={!!done.saved}
          text={
            done.saved
              ? `Saved as ${done.saved}, with each name, email and new password.`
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
      title={`New passwords for ${teachersText(count)}?`}
      description="Their old passwords stop working right away. The new ones come in one Excel sheet."
      primary={busy ? 'Making…' : `Make ${n(count)} new ${count === 1 ? 'password' : 'passwords'}`}
      onPrimary={onConfirm}
      testID="teacher-passwords"
    >
      {names.length ? <TeacherNames names={names} total={count} /> : null}
    </Confirm>
  );
}

/** After an import: how many were added and where their passwords are. */
export function ImportedPopup({
  done,
  onClose,
}: {
  done: { count: number; saved: string | null } | null;
  onClose: () => void;
}) {
  return (
    <Confirm
      open={done !== null}
      onClose={onClose}
      tile={<IconTile icon={Check} tone="green" />}
      title={done ? `${teachersText(done.count)} added` : ''}
      description="Each one signs in with their email and the password in the sheet."
      primary="Done"
      onPrimary={onClose}
      secondary={null}
      testID="teachers-imported"
    >
      {done ? (
        <SavedLine
          ok={!!done.saved}
          text={
            done.saved
              ? `Saved as ${done.saved}, with each name, email and password. You see these passwords only now.`
              : 'This device couldn’t save the Excel sheet. Make new passwords for them from the list.'
          }
        />
      ) : null}
    </Confirm>
  );
}
