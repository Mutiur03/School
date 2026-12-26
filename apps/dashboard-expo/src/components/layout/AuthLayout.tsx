/**
 * Shared frame for the pre-auth screens (school code, confirm, sign in, reset, platform sign-in).
 * One centred column on every size, in the app's plain colours:
 *  - laptop / tablet (>= 768): light grey page, the `top` block (school logo and name), a white
 *    bordered card holding the form, and the footer link under the card.
 *  - phone: plain white page, the same column without a card, footer at the bottom.
 */
import { Fragment, useState, type ReactNode } from 'react';
import { Image, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SplashReady } from '@/boot/splash';
import { Icon } from '@/components/ui/Icon';
import { AlertCircle, Check, School, XIcon, type LucideIcon } from '@/components/ui/icons';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { Text } from '@/components/ui/Text';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { EdgeSwipe } from './EdgeSwipe';

export function SchoolMark({ logoUrl, size = 56 }: { logoUrl: string | null; size?: number }) {
  // A logo that fails to load (missing file, wrong CDN) shows the school icon, not an empty box.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const radius = Math.round(size / 4);
  return logoUrl && logoUrl !== failedUrl ? (
    <Image
      source={{ uri: logoUrl }}
      onError={() => setFailedUrl(logoUrl)}
      accessibilityIgnoresInvertColors
      style={{ width: size, height: size, borderRadius: radius }}
    />
  ) : (
    <View
      className="border-border bg-muted items-center justify-center border"
      style={{ width: size, height: size, borderRadius: radius }}
    >
      <Icon icon={School} size={size / 2} color="foreground" />
    </View>
  );
}

/** School logo, name and address, centred: the top of the sign-in column. */
export function SchoolBrand({
  logoUrl,
  name,
  host,
}: {
  logoUrl: string | null;
  name: string;
  host?: string | null;
}) {
  const wide = useBreakpoint() === 'desktop';
  return (
    <View className="items-center gap-3" testID="auth-school-brand">
      <SchoolMark logoUrl={logoUrl} size={wide ? 72 : 56} />
      <View className="items-center">
        <Text
          size={wide ? 'xl' : 'lg'}
          weight="bold"
          className="text-center"
          testID="auth-school-name"
        >
          {name}
        </Text>
        {host ? (
          <Text size="sm" color="mutedForeground" className="text-center">
            {host}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** A big round icon for screens without a school yet (school code, platform, done). */
export function RoundIcon({ icon, size = 64 }: { icon: LucideIcon; size?: number }) {
  return (
    <View
      className="bg-muted items-center justify-center self-center rounded-full"
      style={{ width: size, height: size }}
    >
      <Icon icon={icon} size={size / 2} color="foreground" />
    </View>
  );
}

export function AuthLayout({
  title,
  description,
  top,
  topOnPhone = true,
  header,
  footer,
  testID,
  children,
}: {
  title: string;
  description?: string;
  /** Above the card on wide screens, at the top of the column on phones. */
  top?: ReactNode;
  /** false: phones skip `top` (the reset steps keep the phone screen for the form). */
  topOnPhone?: boolean;
  /** Inside the card, above the title (step indicator). */
  header?: ReactNode;
  footer?: ReactNode;
  testID?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const wide = useBreakpoint() === 'desktop';
  const body = (
    <>
      {header}
      <View className="items-center gap-1">
        <Text size="2xl" weight="bold" accessibilityRole="header" className="text-center">
          {title}
        </Text>
        {description ? (
          <Text size="base" color="mutedForeground" className="text-center">
            {description}
          </Text>
        ) : null}
      </View>
      {children}
    </>
  );

  if (wide) {
    return (
      <EdgeSwipe className="flex-1 bg-slate-50">
        <SplashReady />
        <KeyboardAwareScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            alignItems: 'center',
            paddingTop: 32 + insets.top,
            paddingBottom: 32 + insets.bottom,
            paddingHorizontal: 24,
            gap: 24,
          }}
        >
          {top}
          <View
            testID={testID}
            className="border-border bg-card w-full max-w-[440px] gap-5 rounded-2xl border p-8"
          >
            {body}
          </View>
          {footer ? <View className="items-center">{footer}</View> : null}
        </KeyboardAwareScrollView>
      </EdgeSwipe>
    );
  }

  return (
    <EdgeSwipe className="bg-background flex-1">
      <SplashReady />
      <KeyboardAwareScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: 32 + insets.top,
          paddingBottom: 16 + insets.bottom,
          paddingHorizontal: 20,
        }}
      >
        <View
          testID={testID}
          style={{ flex: 1 }}
          className="w-full max-w-[440px] justify-center gap-5 self-center"
        >
          {topOnPhone ? top : null}
          {body}
        </View>
        {footer ? <View className="items-center pb-3 pt-4">{footer}</View> : null}
      </KeyboardAwareScrollView>
    </EdgeSwipe>
  );
}

export function FieldLabel({
  children,
  nativeID,
  right,
}: {
  children: string;
  nativeID?: string;
  /** e.g. the "Forgot password?" link, at the end of the label row. */
  right?: ReactNode;
}) {
  const label = (
    <Text size="sm" weight="semibold" nativeID={nativeID} className="text-slate-700">
      {children}
    </Text>
  );
  if (!right) return label;
  return (
    <View className="flex-row items-center justify-between gap-2">
      {label}
      {right}
    </View>
  );
}

/** Grey help line under a field. */
export function FieldHint({ children }: { children: string }) {
  return (
    <Text size="sm" color="mutedForeground">
      {children}
    </Text>
  );
}

/** Red line under the field it belongs to. */
export function FieldError({ children, testID }: { children: string; testID?: string }) {
  return (
    <Text size="sm" color="destructive" testID={testID}>
      {children}
    </Text>
  );
}

/**
 * The one red box above the main button for what the server said. The first sentence is bold:
 * "Those details didn't match." then "Check them and try again."
 */
export function AuthAlert({ message, testID }: { message: string; testID?: string }) {
  const cut = message.indexOf('. ');
  const lead = cut > 0 ? message.slice(0, cut + 1) : message;
  const rest = cut > 0 ? message.slice(cut + 2) : '';
  return (
    <View
      accessibilityRole="alert"
      testID={testID}
      className="flex-row items-start gap-2.5 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-3"
    >
      <View className="mt-0.5">
        <Icon icon={AlertCircle} size={18} rawColor="#b91c1c" />
      </View>
      <Text size="sm" className="flex-1 text-red-900">
        <Text size="sm" weight="bold" className="text-red-900">
          {lead}
        </Text>
        {rest ? ` ${rest}` : ''}
      </Text>
    </View>
  );
}

/** Grey line that says which role the form signs in, when the role is fixed. */
export function SigningAs({
  icon,
  role,
  testID,
  labelTestID,
}: {
  icon: LucideIcon;
  role: string;
  testID?: string;
  labelTestID?: string;
}) {
  return (
    <View
      testID={testID}
      accessibilityLabel={`Signing in as ${role}`}
      className="bg-muted min-h-11 flex-row items-center justify-center gap-2 rounded-xl px-3"
    >
      <Icon icon={icon} size={16} rawColor="#334155" />
      <Text size="sm" className="text-slate-700" testID={labelTestID}>
        Signing in as{' '}
        <Text size="sm" weight="bold" className="text-slate-700">
          {role}
        </Text>
      </Text>
    </View>
  );
}

/** Bold slate text link with a 44px touch area. */
export function TextLink({
  label,
  onPress,
  testID,
  disabled,
  size = 'sm',
}: {
  label: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
  size?: 'xs' | 'sm';
}) {
  const [hovered, setHovered] = useState(false);
  return (
    <Pressable
      accessibilityRole="link"
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      hitSlop={{ top: 12, bottom: 12 }}
      className={cn('justify-center', disabled && 'opacity-50')}
    >
      <Text size={size} weight="semibold" className={cn(hovered && 'underline')}>
        {label}
      </Text>
    </Pressable>
  );
}

/** "Not your school? [Switch school]" under the card. */
export function AuthFooterLink({
  lead,
  label,
  onPress,
  testID,
  disabled,
}: {
  lead?: string;
  label: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-1">
      {lead ? (
        <Text size="sm" color="mutedForeground">
          {lead}
        </Text>
      ) : null}
      <TextLink label={label} onPress={onPress} testID={testID} disabled={disabled} />
    </View>
  );
}

/** "Account · Code · New password" with numbered dots; done steps show a tick. */
export function StepDots({ labels, current }: { labels: readonly string[]; current: number }) {
  return (
    <View
      className="flex-row items-center gap-2"
      accessibilityLabel={`Step ${current} of ${labels.length}`}
    >
      {labels.map((l, i) => {
        const n = i + 1;
        const on = n <= current;
        return (
          <Fragment key={l}>
            {i > 0 ? <View className="bg-border h-[1.5px] min-w-2.5" style={{ flex: 1 }} /> : null}
            <View className="flex-row items-center gap-1.5">
              <View
                className={cn(
                  'h-[22px] w-[22px] items-center justify-center rounded-full border-[1.5px]',
                  on ? 'border-primary bg-primary' : 'border-slate-300 bg-white',
                )}
              >
                {n < current ? (
                  <Icon icon={Check} size={12} color="primaryForeground" strokeWidth={3} />
                ) : (
                  <Text
                    size="xs"
                    weight="semibold"
                    color={on ? 'primaryForeground' : 'mutedForeground'}
                  >
                    {String(n)}
                  </Text>
                )}
              </View>
              <Text
                size="sm"
                weight={n === current ? 'semibold' : 'medium'}
                color={on ? 'foreground' : 'mutedForeground'}
              >
                {l}
              </Text>
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

/** Live checklist for a new password: slate tick when met, grey cross when not. */
export function RuleList({ rules }: { rules: readonly { label: string; ok: boolean }[] }) {
  return (
    <View className="gap-1.5" testID="password-rules">
      {rules.map((r) => (
        <View key={r.label} className="flex-row items-center gap-2">
          <Icon
            icon={r.ok ? Check : XIcon}
            size={14}
            color={r.ok ? 'foreground' : 'mutedForeground'}
            strokeWidth={2.5}
          />
          <Text size="sm" color={r.ok ? 'foreground' : 'mutedForeground'}>
            {r.label}
          </Text>
        </View>
      ))}
    </View>
  );
}
