/** Money field for the fee and accounts forms. */
import { Input } from '@/components/ui/Input';
import { sanitizeMoneyText } from '@/lib/money/money';
import { cn } from '@/lib/utils';

/** Amount text field: digits, one point, commas; decimal keypad; right-aligned. */
export function MoneyInput({
  value,
  onChange,
  label,
  allowNegative,
  invalid,
  placeholder = '0.00',
  className,
  testID,
  editable,
}: {
  value: string;
  onChange: (text: string) => void;
  label: string;
  allowNegative?: boolean;
  invalid?: boolean;
  placeholder?: string;
  className?: string;
  testID?: string;
  editable?: boolean;
}) {
  return (
    <Input
      value={value}
      onChangeText={(t) => onChange(sanitizeMoneyText(t, allowNegative))}
      keyboardType={allowNegative ? 'numbers-and-punctuation' : 'decimal-pad'}
      inputMode="decimal"
      accessibilityLabel={label}
      placeholder={placeholder}
      testID={testID}
      editable={editable}
      invalid={invalid}
      stateIcon={false}
      className={cn('text-right tabular-nums', className)}
    />
  );
}
