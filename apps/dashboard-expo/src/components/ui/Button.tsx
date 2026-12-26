/**
 * App button, sized to the redesign mockups (nav, attendance, notices, update prompt):
 * 12px corners (10px for `sm`), 15px semibold labels, 44px tall on phones and 40px on wider
 * screens, outline buttons flat with a light border. `active:` reuses the hover colour on touch.
 */
import { useState } from 'react';
import { Pressable, type PressableProps } from 'react-native';
import { linkProps } from '@/navigation/linkProps';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import type { ThemeColors } from '@/theme/tokens';
import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

export type ButtonVariant =
  'default' | 'destructive' | 'outline' | 'outline-red' | 'secondary' | 'ghost' | 'link';
export type ButtonSize = 'default' | 'sm' | 'lg' | 'icon' | 'icon-sm';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  label?: string;
  /** Web: renders an `<a href>` (Ctrl/Cmd+click opens a new tab); `onPress` still handles plain clicks. */
  href?: string;
  icon?: LucideIcon;
  /** Icon after the label, e.g. `More <ChevronDown />` on Student List. */
  iconPosition?: 'start' | 'end';
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

const VARIANT: Record<ButtonVariant, { box: string; fg: keyof ThemeColors }> = {
  default: { box: 'bg-primary hover:bg-primary/90 active:bg-primary/90', fg: 'primaryForeground' },
  destructive: {
    box: 'bg-destructive hover:bg-destructive/90 active:bg-destructive/90',
    fg: 'primaryForeground',
  },
  outline: {
    box: 'border border-border bg-card hover:bg-accent active:bg-accent',
    fg: 'foreground',
  },
  'outline-red': {
    box: 'border border-red-200 bg-card hover:bg-red-50 active:bg-red-50',
    fg: 'destructive',
  },
  secondary: {
    box: 'bg-secondary hover:bg-secondary/80 active:bg-secondary/80',
    fg: 'secondaryForeground',
  },
  ghost: { box: 'hover:bg-accent active:bg-accent', fg: 'foreground' },
  link: { box: '', fg: 'primary' },
};

// [base, with icon + label]. Mockup sizes: 44px phone / 40px wide buttons, 36px small ones,
// 48px for the large full-width actions in sheets.
const SIZE: Record<ButtonSize, [string, string]> = {
  default: ['h-10 px-4 gap-2 rounded-[12px]', 'h-10 px-3.5 gap-2 rounded-[12px]'],
  sm: ['h-9 px-3 gap-1.5 rounded-[10px]', 'h-9 px-2.5 gap-1.5 rounded-[10px]'],
  lg: ['h-12 px-5 gap-2 rounded-[12px]', 'h-12 px-4 gap-2 rounded-[12px]'],
  icon: ['h-9 w-9 rounded-[10px]', 'h-9 w-9 rounded-[10px]'],
  'icon-sm': ['h-8 w-8 rounded-[8px]', 'h-8 w-8 rounded-[8px]'],
};

export function Button({
  label,
  icon,
  iconPosition = 'start',
  variant = 'default',
  size = 'default',
  disabled,
  className,
  href,
  onPress,
  ...rest
}: ButtonProps) {
  const mobile = useBreakpoint() === 'mobile';
  // Only the link variant needs JS hover state (underline is on the child label).
  const [hovered, setHovered] = useState(false);
  const tone = VARIANT[variant];
  const small = size === 'sm' || size === 'icon-sm';
  const iconEl = icon ? <Icon icon={icon} size={small ? 16 : 18} color={tone.fg} /> : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      {...rest}
      {...(href && onPress ? linkProps(href, () => onPress(null as never)) : { onPress })}
      className={cn(
        'web:transition-colors web:duration-150 shrink-0 flex-row items-center justify-center',
        SIZE[size][icon && label ? 1 : 0],
        mobile && size === 'default' && 'h-11',
        tone.box,
        disabled && 'opacity-50',
        className,
      )}
    >
      {iconPosition === 'start' ? iconEl : null}
      {label ? (
        <Text
          size={small ? 'sm' : 'base'}
          weight="semibold"
          color={tone.fg}
          numberOfLines={1}
          className={cn(
            !small && 'text-[15px] leading-5',
            variant === 'link' && hovered && 'underline',
          )}
        >
          {label}
        </Text>
      ) : null}
      {iconPosition === 'end' ? iconEl : null}
    </Pressable>
  );
}
