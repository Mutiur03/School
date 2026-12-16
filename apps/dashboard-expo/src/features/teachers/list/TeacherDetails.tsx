/**
 * Teacher details (mockup "Teachers"): the header with photo, designation and tags, Call and
 * Email, the facts and the signature (with "Add signature" when there is none). Phones show it
 * in a bottom sheet, tablets in a dialog and laptops in a side panel; the action list (More) is
 * shared too.
 */
import { Image, Linking, Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import {
  KeyRound,
  Mail,
  Phone,
  School,
  UserMinus,
  XIcon,
  type LucideIcon,
} from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { fileUrl } from '@/features/student/components';
import { cn } from '@/lib/utils';
import {
  designationLabel,
  mailHref,
  phoneLabel,
  signatureNote,
  teacherFacts,
  telHref,
  type TeacherItem,
} from '../model';
import { Avatar, TeacherTag } from './parts';

/** Photo, name, designation and the tags; `onClose` adds the ✕ (wide screens). */
export function TeacherHeader({
  i,
  size = 72,
  onClose,
  closeSize = 40,
}: {
  i: TeacherItem;
  size?: 64 | 72;
  onClose?: () => void;
  /** 40px in the laptop panel, 44px in the tablet dialog. */
  closeSize?: 40 | 44;
}) {
  return (
    <View className="flex-row items-start gap-3.5">
      <Avatar name={i.t.name} image={i.t.image} size={size} />
      <View className="min-w-0 flex-1 gap-1">
        <Text weight="semibold" accessibilityRole="header" className="text-xl leading-[26px]">
          {i.t.name}
        </Text>
        <Text className="text-sm leading-[19px] text-slate-600">
          {designationLabel(i.t.designation)}
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {i.place ? <TeacherTag big label={`Class teacher · ${i.place}`} tone="class" /> : null}
          {i.hasSignature ? null : <TeacherTag big label="No signature" tone="nosig" />}
        </View>
      </View>
      {onClose ? (
        <Pressable
          testID="teacher-details-close"
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          className={cn(
            'items-center justify-center rounded-[10px] hover:bg-slate-100',
            closeSize === 44 ? 'h-11 w-11' : 'h-10 w-10',
          )}
        >
          <Icon icon={XIcon} size={18} rawColor="#475569" />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Call and Email links. `long` writes the number on the button (laptop panel). */
export function ContactButtons({ i, long }: { i: TeacherItem; long?: boolean }) {
  const links = [
    i.t.phone
      ? {
          id: 'teacher-call',
          icon: Phone,
          label: long ? `Call ${phoneLabel(i.t.phone)}` : 'Call',
          aria: `Call ${i.t.name}, ${i.t.phone}`,
          href: telHref(i.t.phone),
          grow: 1,
        }
      : null,
    i.t.email
      ? {
          id: 'teacher-email',
          icon: Mail,
          label: 'Email',
          aria: `Email ${i.t.name}`,
          href: mailHref(i.t.email),
          // Wide screens: Email is only as wide as its word, Call takes the rest.
          grow: long ? 0 : 1,
        }
      : null,
  ].filter((x): x is NonNullable<typeof x> => x !== null);
  if (!links.length) return null;
  return (
    <View className="flex-row gap-2">
      {links.map((l) => (
        <Pressable
          key={l.id}
          testID={l.id}
          accessibilityRole="link"
          accessibilityLabel={l.aria}
          onPress={() => void Linking.openURL(l.href)}
          style={{ flexGrow: l.grow, flexBasis: l.grow ? 0 : 'auto' }}
          className={cn(
            'min-h-11 flex-row items-center justify-center gap-2 rounded-[12px] border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-50',
            long && !l.grow ? 'px-4' : 'px-3',
          )}
        >
          {long ? null : <Icon icon={l.icon} size={16} rawColor="#0f172a" />}
          <Text weight="semibold" numberOfLines={1} className="text-sm">
            {l.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The facts, label left (112px phones, 120px wide) and value right. */
export function TeacherFacts({ i, year, wide }: { i: TeacherItem; year: number; wide?: boolean }) {
  return (
    <View testID="teacher-facts">
      {teacherFacts(i, year).map((f) => (
        <View
          key={f.label}
          className={cn('flex-row gap-3 border-b border-slate-100', wide ? 'py-[9px]' : 'py-2.5')}
        >
          <Text
            className={cn('shrink-0 text-sm leading-5 text-slate-500', wide ? 'w-[120px]' : 'w-28')}
          >
            {f.label}
          </Text>
          <Text
            selectable
            className={cn(
              'min-w-0 flex-1 text-[15px] leading-5',
              /^(Not given|Not this year|Not known)$/.test(f.value) && 'text-slate-500',
            )}
          >
            {f.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * "SIGNATURE": the image (88px tall on phones, 84 in the panel, 64 beside the label in the
 * tablet dialog) with a line on where it prints, or an amber dashed box with "Add signature".
 */
export function SignatureBlock({
  i,
  height = 88,
  onAdd,
}: {
  i: TeacherItem;
  height?: number;
  onAdd?: () => void;
}) {
  const url = fileUrl(i.t.signature);
  return (
    <View testID="teacher-signature">
      <Text
        weight="semibold"
        accessibilityRole="header"
        className="pb-2 pt-4 text-xs uppercase leading-4 tracking-wider text-slate-500"
      >
        Signature
      </Text>
      {url ? (
        <>
          <View
            className="items-center justify-center rounded-[12px] border border-slate-200 bg-white p-2"
            style={{ height }}
          >
            <Image
              source={{ uri: url }}
              resizeMode="contain"
              accessibilityLabel={`${i.t.name}’s signature`}
              className="h-full w-full"
            />
          </View>
          <Text className="pt-1.5 text-[13px] leading-[18px] text-slate-500">
            {signatureNote(i)}
          </Text>
        </>
      ) : (
        <View className="gap-2.5 rounded-[12px] border border-dashed border-[#fcd34d] bg-amber-50 p-3.5">
          <Text className="text-sm leading-5 text-[#7b3306]">{signatureNote(i)}</Text>
          {onAdd ? (
            <Pressable
              testID="teacher-add-signature"
              accessibilityRole="button"
              onPress={onAdd}
              className="min-h-10 justify-center self-start rounded-[12px] border border-[#fcd34d] bg-white px-3.5 active:opacity-80"
            >
              <Text weight="semibold" className="text-sm text-[#7b3306]">
                Add signature
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

export type TeacherActionId = 'password' | 'classteacher' | 'makeclass' | 'remove';
export type TeacherAction = {
  id: TeacherActionId;
  label: string;
  hint: string;
  icon: LucideIcon;
  danger?: boolean;
};

/** The actions under More, in mockup order. */
export function teacherActions(i: TeacherItem, year: number): TeacherAction[] {
  return [
    {
      id: 'password',
      label: 'Make a new password',
      hint: 'Shown once here. The old one stops working.',
      icon: KeyRound,
    },
    i.place
      ? {
          id: 'classteacher',
          label: `Change class teacher of ${i.place}`,
          hint: `Opens Class teachers for ${year}`,
          icon: School,
        }
      : {
          id: 'makeclass',
          label: 'Make class teacher',
          hint: `Pick a class for ${year}`,
          icon: School,
        },
    {
      id: 'remove',
      label: 'Remove teacher',
      hint: 'Leaves the list and can no longer sign in',
      icon: UserMinus,
      danger: true,
    },
  ];
}
