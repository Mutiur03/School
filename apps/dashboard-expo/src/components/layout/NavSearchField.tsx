/**
 * Menu search in the phone drawer and the wide sidebar, as in the nav mockup: the Input
 * primitive's filled `menu` variant (muted background, no resting border, 10px corners) with a
 * 16px search icon. Sizes: sm 36px with a mouse, md 40px in the phone drawer, lg 42px on tablets
 * (control-spec MENU_FIELD_HEIGHT). Unlike the bordered SearchInput of list screens, it sits flat
 * in the menu; a ring-coloured border shows only while it has focus.
 */
import { Keyboard, Pressable } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Search, XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import type { ControlSize } from '@/components/ui/control';

export function NavSearchField({
  value,
  onChangeText,
  size,
  testID,
}: {
  value: string;
  onChangeText: (v: string) => void;
  size: ControlSize;
  testID?: string;
}) {
  return (
    <Input
      kind="search"
      variant="menu"
      size={size}
      value={value}
      onChangeText={onChangeText}
      placeholder="Search menu"
      accessibilityLabel="Search menu"
      testID={testID}
      returnKeyType="search"
      onSubmitEditing={() => Keyboard.dismiss()}
      leading={<Icon icon={Search} size={16} color="mutedForeground" />}
      trailing={
        value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear search menu"
            testID={testID ? `${testID}-clear` : undefined}
            onPress={() => onChangeText('')}
            hitSlop={8}
            className="h-8 w-8 items-center justify-center rounded-full active:opacity-60"
          >
            <Icon icon={XIcon} size={16} color="mutedForeground" />
          </Pressable>
        ) : undefined
      }
    />
  );
}
