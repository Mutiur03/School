/**
 * Building blocks of the teacher list (mockup "Teachers"): the round photo or initials, the
 * "No signature" and "Class teacher" tags, the phone row, the tablet card row and the amber
 * "class teachers have no signature" card.
 */
import { Image, Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Signature } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { fileUrl } from '@/features/student/components';
import { TickBox } from '@/features/students/list/parts';
import { cn } from '@/lib/utils';
import { cardSub, initials, phoneLabel, rowAria, rowSub, type TeacherItem } from '../model';

const SIZE = {
  32: { box: 'h-8 w-8', text: 'text-[13px]' },
  36: { box: 'h-9 w-9', text: 'text-[13px]' },
  44: { box: 'h-11 w-11', text: 'text-[15px]' },
  64: { box: 'h-16 w-16', text: 'text-[22px] leading-7' },
  72: { box: 'h-[72px] w-[72px]', text: 'text-2xl leading-8' },
} as const;

/** The teacher's photo, or the initials on a grey circle. */
export function Avatar({
  name,
  image,
  size = 44,
}: {
  name: string;
  image?: string | null;
  size?: keyof typeof SIZE;
}) {
  const url = fileUrl(image ?? null);
  const s = SIZE[size];
  return url ? (
    <Image
      source={{ uri: url }}
      accessibilityElementsHidden
      importantForAccessibility="no"
      resizeMode="cover"
      className={cn('shrink-0 rounded-full bg-slate-100', s.box)}
    />
  ) : (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={cn('shrink-0 items-center justify-center rounded-full bg-slate-100', s.box)}
    >
      <Text weight="semibold" className={cn('text-slate-500', s.text)}>
        {initials(name)}
      </Text>
    </View>
  );
}

const TAG = {
  nosig: { bg: 'bg-amber-50', fg: '#973c00' },
  added: { bg: 'bg-emerald-50', fg: '#006045' },
  class: { bg: 'bg-blue-50', fg: '#1d4ed8' },
} as const;

export function TeacherTag({
  label,
  tone,
  big,
}: {
  label: string;
  tone: keyof typeof TAG;
  big?: boolean;
}) {
  return (
    <View className={cn('self-start rounded-full', big ? 'px-2 py-px' : 'px-[7px]', TAG[tone].bg)}>
      <Text
        weight="semibold"
        className={cn('text-xs', big ? 'leading-5' : 'leading-[18px]')}
        style={{ color: TAG[tone].fg }}
      >
        {label}
      </Text>
    </View>
  );
}

/** Phone row: 64px, round photo, name, "Class teacher · Ten A · phone", No signature tag. */
export function PhoneTeacherRow({
  i,
  grouped,
  selecting,
  selected,
  onPress,
  onLongPress,
}: {
  i: TeacherItem;
  grouped: boolean;
  selecting: boolean;
  selected: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  return (
    <Pressable
      testID={`teacher-row-${i.t.id}`}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={rowAria(i)}
      onPress={onPress}
      onLongPress={onLongPress}
      className={cn(
        'min-h-16 flex-row items-center gap-3 border-b border-slate-100 bg-white px-4 py-2 active:bg-slate-50',
        selected && 'bg-slate-100',
      )}
    >
      {selecting ? <TickBox on={selected} /> : null}
      <Avatar name={i.t.name} image={i.t.image} />
      <View className="min-w-0 flex-1">
        <Text weight="medium" numberOfLines={1} className="text-[15px] leading-5">
          {i.t.name}
        </Text>
        <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
          {rowSub(i, grouped)}
        </Text>
      </View>
      {i.hasSignature ? null : <TeacherTag label="No signature" tone="nosig" />}
    </Pressable>
  );
}

/** Tablet (768–1023px) card row: photo, name, class teacher line, phone, signature slot. */
export function CardTeacherRow({
  i,
  grouped,
  open,
  selecting,
  selected,
  onPress,
}: {
  i: TeacherItem;
  grouped: boolean;
  open: boolean;
  selecting: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={`teacher-row-${i.t.id}`}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      accessibilityLabel={rowAria(i)}
      onPress={onPress}
      className={cn(
        'min-h-16 flex-row items-center gap-3.5 border-b border-slate-100 px-4 py-2 hover:bg-slate-50',
        open ? 'bg-blue-50' : selected ? 'bg-slate-100' : 'bg-white',
      )}
    >
      {selecting ? <TickBox on={selected} /> : null}
      <Avatar name={i.t.name} image={i.t.image} />
      <View className="min-w-0 flex-1">
        <Text
          weight={open ? 'semibold' : 'medium'}
          numberOfLines={1}
          className="text-[15px] leading-5"
        >
          {i.t.name}
        </Text>
        <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
          {cardSub(i, grouped)}
        </Text>
      </View>
      <Text tabular numberOfLines={1} className="w-[140px] text-sm text-slate-600">
        {i.t.phone ? phoneLabel(i.t.phone) : null}
      </Text>
      <View className="w-[104px] items-end">
        {i.hasSignature ? null : <TeacherTag label="No signature" tone="nosig" />}
      </View>
    </Pressable>
  );
}

/** Phone: amber card "3 class teachers have no signature…" with Show. */
export function AttentionCard({ text, onShow }: { text: string; onShow: () => void }) {
  return (
    <View
      testID="teachers-attention"
      className="flex-row items-center gap-2.5 rounded-[14px] border border-[#fee685] bg-amber-50"
      style={{
        marginHorizontal: 12,
        marginTop: 10,
        marginBottom: 2,
        padding: 10,
        paddingLeft: 12,
        paddingRight: 8,
      }}
    >
      <Icon icon={Signature} size={20} rawColor="#bb4d00" />
      <Text className="min-w-0 flex-1 text-sm leading-[19px] text-[#7b3306]">{text}</Text>
      <Pressable
        testID="teachers-attention-show"
        accessibilityRole="button"
        accessibilityLabel={`Show them. ${text}`}
        onPress={onShow}
        className="min-h-10 shrink-0 justify-center rounded-[10px] border border-[#fcd34d] bg-white px-3 active:opacity-80"
      >
        <Text weight="semibold" className="text-sm text-[#7b3306]">
          Show
        </Text>
      </Pressable>
    </View>
  );
}

/** Wide: the slim amber button on the right of the chips. */
export function AttentionButton({ text, onShow }: { text: string; onShow: () => void }) {
  return (
    <Pressable
      testID="teachers-attention"
      accessibilityRole="button"
      accessibilityLabel={`${text}. Show them`}
      onPress={onShow}
      className="min-h-10 flex-row items-center gap-2 rounded-[12px] border border-[#fee685] bg-amber-50 px-3 active:opacity-80"
    >
      <Icon icon={Signature} size={18} rawColor="#bb4d00" />
      <Text weight="medium" className="text-sm text-[#7b3306]">
        {text}{' '}
        <Text weight="semibold" className="text-sm text-[#7b3306] underline">
          Show
        </Text>
      </Text>
    </Pressable>
  );
}
