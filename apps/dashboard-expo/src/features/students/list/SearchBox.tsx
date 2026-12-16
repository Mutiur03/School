import { Keyboard, Pressable } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Search, XIcon } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';

/** The list's search box: the Input primitive at 44px with a search icon and a clear button. */
export function StudentSearch({
  value,
  onChange,
  onClear,
  filled,
  placeholder = 'Name, roll or guardian’s phone',
  label = 'Search students',
  testID = 'student-search',
}: {
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
  filled?: boolean;
  placeholder?: string;
  label?: string;
  testID?: string;
}) {
  return (
    <Input
      testID={testID}
      kind="search"
      size="lg"
      variant={filled ? 'menu' : 'default'}
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      accessibilityLabel={label}
      returnKeyType="search"
      onSubmitEditing={() => Keyboard.dismiss()}
      autoCorrect={false}
      style={{ height: 44, borderRadius: 12, fontSize: 15 }}
      leading={<Icon icon={Search} size={18} rawColor="#64748b" />}
      trailing={
        value ? (
          <Pressable
            testID={`${testID}-clear`}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
            onPress={onClear}
            hitSlop={4}
            className="h-10 w-10 items-center justify-center rounded-[10px] active:opacity-60"
          >
            <Icon icon={XIcon} size={18} rawColor="#64748b" />
          </Pressable>
        ) : undefined
      }
    />
  );
}
