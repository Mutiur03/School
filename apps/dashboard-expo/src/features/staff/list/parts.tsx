/**
 * Building blocks of the staff page (mockup "Staff list"): the "No photo" tag, the row with a
 * Call button, the person's header, Call and Email, the facts, the website line and the More
 * actions, the loading rows and the empty / no-match / error message.
 */
import { Linking, Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  Camera,
  Copy,
  Globe,
  Mail,
  Pencil,
  Phone,
  Search,
  UserMinus,
  XIcon,
  type LucideIcon,
} from '@/components/ui/icons';
import { Skeleton } from '@/components/ui/states';
import { Text } from '@/components/ui/Text';
import { Avatar, TeacherTag } from '@/features/teachers/list/parts';
import type { StaffRow } from '@/lib/api';
import { cn } from '@/lib/utils';
import { mailHref, phoneLabel, staffFacts, telHref } from '../model';

export { Avatar };

export function NoPhotoTag({ big }: { big?: boolean }) {
  return <TeacherTag label="No photo" tone="nosig" big={big} />;
}

const designationOf = (s: StaffRow) => s.designation?.trim() || 'Designation not set';

/** Phone and tablet row: photo, name (+ No photo), phone, and a round Call button. */
export function StaffListRow({
  s,
  open,
  onPress,
}: {
  s: StaffRow;
  open?: boolean;
  onPress: () => void;
}) {
  return (
    <View
      className={cn(
        'min-h-16 flex-row items-center gap-3 border-b border-slate-100 py-2 pl-4 pr-2',
        open ? 'bg-blue-50' : 'bg-white',
      )}
    >
      <Pressable
        testID={`staff-row-${s.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${s.name}, ${designationOf(s)}${s.image ? '' : ', no photo'}`}
        onPress={onPress}
        className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80"
      >
        <Avatar name={s.name} image={s.image} />
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-2">
            <Text weight="semibold" numberOfLines={1} className="shrink text-[15px] leading-5">
              {s.name}
            </Text>
            {s.image ? null : <NoPhotoTag />}
          </View>
          <Text tabular numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
            {s.phone ? phoneLabel(s.phone) : 'No phone'}
          </Text>
        </View>
      </Pressable>
      {s.phone ? (
        <Pressable
          testID={`staff-call-${s.id}`}
          accessibilityRole="link"
          accessibilityLabel={`Call ${s.name}, ${phoneLabel(s.phone)}`}
          onPress={() => void Linking.openURL(telHref(s.phone))}
          className="h-11 w-11 items-center justify-center rounded-[10px] active:bg-slate-100"
        >
          <Icon icon={Phone} size={18} rawColor="#0f172a" />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Photo, name and designation; `size` 64 or 72. */
export function StaffHeader({ s, size = 64 }: { s: StaffRow; size?: 64 | 72 }) {
  return (
    <View className="flex-row items-center gap-3.5">
      <Avatar name={s.name} image={s.image} size={size} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text weight="bold" accessibilityRole="header" className="text-xl leading-[26px]">
          {s.name}
        </Text>
        <Text className="text-sm leading-5 text-slate-500">{designationOf(s)}</Text>
      </View>
    </View>
  );
}

/** "Staff member" bar with More (⋯) and ✕, over the panel, dialog and sheet. */
export function DetailsBar({
  label = 'Staff member',
  moreRef,
  onMore,
  onClose,
  moreOpen,
}: {
  label?: string;
  moreRef?: React.Ref<View>;
  onMore: () => void;
  onClose: () => void;
  moreOpen?: boolean;
}) {
  return (
    <View className="flex-row items-center gap-1">
      <Text className="flex-1 text-[13px] text-slate-500">{label}</Text>
      <Pressable
        ref={moreRef}
        testID="staff-more"
        accessibilityRole="button"
        accessibilityLabel="More for this person"
        accessibilityState={{ expanded: !!moreOpen }}
        onPress={onMore}
        className="h-11 w-11 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100"
      >
        <Text weight="bold" className="text-lg leading-5 text-slate-700">
          ⋯
        </Text>
      </Pressable>
      <Pressable
        testID="staff-details-close"
        accessibilityRole="button"
        accessibilityLabel="Close"
        onPress={onClose}
        className="h-11 w-11 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100"
      >
        <Icon icon={XIcon} size={18} rawColor="#475569" />
      </Pressable>
    </View>
  );
}

/** Call and Email: two equal buttons with icons; Email greys out when there is none. */
export function StaffContact({ s, tall }: { s: StaffRow; tall?: boolean }) {
  const links = [
    {
      id: 'staff-call',
      icon: Phone,
      label: 'Call',
      aria: `Call ${s.name}`,
      href: s.phone ? telHref(s.phone) : null,
    },
    {
      id: 'staff-email',
      icon: Mail,
      label: 'Email',
      aria: `Email ${s.name}`,
      href: s.email ? mailHref(s.email) : null,
    },
  ];
  return (
    <View className="flex-row gap-2">
      {links.map((l) => (
        <Pressable
          key={l.id}
          testID={l.id}
          accessibilityRole="link"
          accessibilityLabel={l.href ? l.aria : `${l.label}: not added`}
          accessibilityState={{ disabled: !l.href }}
          disabled={!l.href}
          onPress={() => (l.href ? void Linking.openURL(l.href) : undefined)}
          style={{ flex: 1 }}
          className={cn(
            'flex-row items-center justify-center gap-2 rounded-[10px] border bg-white px-3 hover:bg-slate-50 active:bg-slate-50',
            tall ? 'min-h-12' : 'min-h-11',
            l.href ? 'border-slate-300' : 'border-slate-200',
          )}
        >
          <Icon icon={l.icon} size={16} rawColor={l.href ? '#0f172a' : '#94a3b8'} />
          <Text
            weight="semibold"
            className={cn('text-sm', l.href ? 'text-slate-900' : 'text-slate-400')}
          >
            {l.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Phone, Email, Address rows (label 90px left). */
export function StaffFacts({ s }: { s: StaffRow }) {
  return (
    <View testID="staff-facts">
      {staffFacts(s).map((f) => (
        <View key={f.label} className="flex-row gap-3 border-b border-slate-100 py-2.5">
          <Text className="w-[90px] shrink-0 text-sm leading-5 text-slate-500">{f.label}</Text>
          <Text
            selectable
            tabular={f.label === 'Phone'}
            className={cn('min-w-0 flex-1 text-sm leading-5', f.empty && 'text-slate-400')}
          >
            {f.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** "Shown with photo on the school website", or the amber No photo note. */
export function PhotoNote({ s }: { s: StaffRow }) {
  if (s.image)
    return (
      <View className="flex-row items-center gap-2">
        <Icon icon={Globe} size={14} rawColor="#64748b" />
        <Text className="text-[13px] leading-[18px] text-slate-500">
          Shown with photo on the school website
        </Text>
      </View>
    );
  return (
    <View
      testID="staff-no-photo-note"
      className="flex-row gap-2.5 rounded-[10px] border border-[#fde68a] bg-amber-50 px-3 py-2.5"
    >
      <Icon icon={AlertTriangle} size={16} rawColor="#78350f" />
      <Text className="min-w-0 flex-1 text-[13px] leading-[18px] text-[#78350f]">
        <Text weight="bold" className="text-[13px] text-[#78350f]">
          No photo.
        </Text>{' '}
        The school website shows initials for this person. Add a photo from Edit.
      </Text>
    </View>
  );
}

/** Outlined "Edit details" with a pencil, under the facts. */
export function EditButton({ onPress, tall }: { onPress: () => void; tall?: boolean }) {
  return (
    <Pressable
      testID="staff-edit"
      accessibilityRole="button"
      onPress={onPress}
      className={cn(
        'flex-row items-center justify-center gap-2 rounded-[10px] border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-50',
        tall ? 'min-h-12' : 'min-h-11',
      )}
    >
      <Icon icon={Pencil} size={16} rawColor="#0f172a" />
      <Text weight="semibold" className="text-sm">
        Edit details
      </Text>
    </Pressable>
  );
}

export type StaffActionId = 'edit' | 'photo' | 'copy' | 'remove';
export type StaffAction = {
  id: StaffActionId;
  label: string;
  hint: string;
  icon: LucideIcon;
  danger?: boolean;
};

/** The actions under More, in mockup order. */
export function staffActions(s: StaffRow): StaffAction[] {
  return [
    {
      id: 'edit',
      label: 'Edit details',
      hint: 'Name, designation, phone, email, address',
      icon: Pencil,
    },
    {
      id: 'photo',
      label: s.image ? 'Change photo' : 'Add photo',
      hint: 'Shown on the school website',
      icon: Camera,
    },
    ...(s.phone
      ? [{ id: 'copy' as const, label: 'Copy phone number', hint: phoneLabel(s.phone), icon: Copy }]
      : []),
    {
      id: 'remove',
      label: 'Remove from staff',
      hint: 'Also takes them off the school website',
      icon: UserMinus,
      danger: true,
    },
  ];
}

/** Rows while the list loads: a round photo and two bars. */
export function StaffSkeletons({ count = 9 }: { count?: number }) {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading staff" testID="staff-loading">
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          className="h-16 flex-row items-center gap-3 border-b border-slate-100 px-4 py-2"
        >
          <Skeleton width={44} height={44} className="rounded-full" />
          <View className="flex-1 gap-2">
            <Skeleton width={`${45 + ((i * 13) % 30)}%`} height={12} className="rounded-md" />
            <Skeleton width={`${30 + ((i * 7) % 20)}%`} height={10} className="rounded-md" />
          </View>
        </View>
      ))}
    </View>
  );
}

type Btn = {
  label: string;
  onPress: () => void;
  primary?: boolean;
  icon?: LucideIcon;
  testID: string;
};

/** Empty, no-match or error message with its buttons; `wide` puts it in a bordered card. */
export function StaffStateMessage({
  kind,
  title,
  text,
  buttons,
  wide,
}: {
  kind: 'empty' | 'nomatch' | 'error';
  title: string;
  text: string;
  buttons: Btn[];
  wide?: boolean;
}) {
  const icon = kind === 'error' ? AlertCircle : kind === 'nomatch' ? Search : Briefcase;
  return (
    <View
      testID={`staff-${kind}`}
      accessibilityRole={kind === 'error' ? 'alert' : undefined}
      className={cn(
        'items-center gap-2.5',
        wide ? 'rounded-[12px] border border-slate-200 bg-white px-6 py-12' : 'px-7 pb-6 pt-16',
      )}
    >
      <View
        className={cn(
          'h-16 w-16 items-center justify-center rounded-full',
          kind === 'error' ? 'bg-red-50' : 'bg-slate-100',
        )}
      >
        <Icon icon={icon} size={28} rawColor={kind === 'error' ? '#c10007' : '#475569'} />
      </View>
      <Text weight="bold" className="text-center text-lg leading-6">
        {title}
      </Text>
      <Text className="max-w-[420px] text-center text-[15px] leading-[22px] text-slate-500">
        {text}
      </Text>
      <View className="flex-row flex-wrap justify-center gap-2 pt-1.5">
        {buttons.map((b) => (
          <Pressable
            key={b.testID}
            testID={b.testID}
            accessibilityRole="button"
            onPress={b.onPress}
            className={cn(
              'min-h-12 flex-row items-center justify-center gap-2 rounded-[10px] px-5 active:opacity-80',
              b.primary ? 'bg-slate-900' : 'border border-slate-300 bg-white',
            )}
          >
            {b.icon ? (
              <Icon icon={b.icon} size={18} rawColor={b.primary ? '#ffffff' : '#0f172a'} />
            ) : null}
            <Text
              weight="semibold"
              className="text-[15px]"
              style={{ color: b.primary ? '#ffffff' : '#0f172a' }}
            >
              {b.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
