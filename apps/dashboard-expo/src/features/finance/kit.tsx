/**
 * Shared pieces of the redesigned fees and accounts pages (mockup "Accounts and fees redesign"):
 * filter fields with the label inside, plain tables with columns sized by share, notes, amounts
 * and the dialog with a title bar and a ruled footer (a bottom sheet on phones). Cards, stats,
 * pills and centred messages come from the super admin kit, drawn to the same spec.
 */
import { useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PageLayout } from '@/components/layout/PageLayout';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { Button } from '@/components/ui/Button';
import { CloseButton } from '@/components/ui/Dialog';
import { Fab } from '@/components/ui/Fab';
import { FormChain } from '@/components/ui/form-chain';
import { Icon } from '@/components/ui/Icon';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Info,
  TriangleAlert,
  XIcon,
  type LucideIcon,
} from '@/components/ui/icons';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { usePopover } from '@/components/ui/Popover';
import { OptionSheet } from '@/components/ui/select-parts';
import type { SelectOption } from '@/components/ui/Select';
import { Text } from '@/components/ui/Text';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { formatMoney, type Paisa } from '@/lib/money/money';
import { cn } from '@/lib/utils';

/**
 * Page frame: title, one plain line on what the page is for, actions on the right. Phones show
 * the title in the top bar only, with 16px between blocks instead of 24.
 */
export function FinancePage({
  title,
  description,
  actions,
  footer,
  fab,
  onRefresh,
  refreshing,
  scrollKey,
  children,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  /** Full-width bar under the page (pass null to keep it out for now). */
  footer?: ReactNode;
  /** Phones: the page's add button, floating at the bottom right. */
  fab?: { label: string; onPress: () => void; testID?: string };
  onRefresh?: () => void;
  refreshing?: boolean;
  /** See PageLayout: one per step of the page. */
  scrollKey?: string;
  children: ReactNode;
}) {
  const phone = useBreakpoint() === 'mobile';
  const page = (
    <PageLayout
      title={title}
      scrollKey={scrollKey}
      description={description}
      actions={actions}
      hideHeader={phone}
      footer={footer === undefined ? undefined : footer}
      dockFooter
      onRefresh={onRefresh}
      refreshing={refreshing}
    >
      <View className={cn(phone ? 'gap-4' : 'gap-6', phone && fab && 'pb-20')}>{children}</View>
    </PageLayout>
  );
  if (!fab) return page;
  return (
    <View className="flex-1">
      {page}
      {phone ? <Fab {...fab} /> : null}
    </View>
  );
}

/** The docked bar under a page: white, ruled on top, safe-area aware. */
export function FootBar({ children, testID }: { children: ReactNode; testID?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View
      testID={testID}
      className="border-t border-slate-200 bg-white px-4 pt-3 sm:px-6 lg:px-8"
      style={{ paddingBottom: 12 + insets.bottom }}
    >
      {children}
    </View>
  );
}

/** Amount in BD grouping, right side of a row; negatives in red. */
export function Amount({
  value,
  strong,
  muted,
  dash,
  className,
}: {
  value: Paisa;
  strong?: boolean;
  muted?: boolean;
  /** Show "–" for zero. */
  dash?: boolean;
  className?: string;
}) {
  return (
    <Text
      tabular
      numberOfLines={1}
      weight={strong ? 'semibold' : 'regular'}
      className={cn(
        'text-right text-[14px] leading-5',
        value < 0 ? 'text-red-700' : muted || (dash && value === 0) ? 'text-slate-500' : null,
        className,
      )}
    >
      {dash && value === 0 ? '–' : formatMoney(value)}
    </Text>
  );
}

const FIELD = 'flex-row items-center gap-1.5 rounded-[10px] border border-slate-300 bg-white px-3';

/** Select with its label inside: "Class  All". 40px tall, 44px on phones. */
export function FilterSelect<T extends string | number>({
  label,
  value,
  options,
  text: shown,
  onChange,
  disabled,
  className,
  icon = ChevronDown,
  testID,
}: {
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  /** Shown in the field in place of the option's label. */
  text?: string;
  onChange: (v: T) => void;
  disabled?: boolean;
  /** Width, e.g. `w-[150px]`. */
  className?: string;
  /** At the end of the field, in place of the arrow. */
  icon?: LucideIcon;
  testID?: string;
}) {
  const pop = usePopover();
  const phone = useBreakpoint() === 'mobile';
  const text = shown ?? options.find((o) => o.value === value)?.label ?? '';
  return (
    <>
      <Pressable
        ref={pop.ref}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${text}`}
        accessibilityState={{ disabled: !!disabled, expanded: pop.isOpen }}
        disabled={disabled}
        onPress={pop.open}
        className={cn(
          FIELD,
          phone ? 'h-11' : 'h-10',
          disabled ? 'bg-slate-50 opacity-60' : 'hover:bg-slate-50 active:bg-slate-50',
          className,
        )}
      >
        <Text className="text-[13px] text-slate-500">{label}</Text>
        <Text weight="semibold" numberOfLines={1} className="min-w-0 flex-1 text-[14px]">
          {text}
        </Text>
        <Icon icon={icon} size={16} rawColor="#64748b" />
      </Pressable>
      <OptionSheet
        pop={pop}
        title={label}
        options={options}
        renderOption={(o, row, textSize) => (
          <Pressable
            key={String(o.value)}
            accessibilityRole="menuitem"
            accessibilityState={{ selected: o.value === value }}
            aria-selected={o.value === value}
            onPress={() => {
              pop.close();
              onChange(o.value);
            }}
            className={cn(row, 'justify-between', o.value === value && 'bg-accent')}
          >
            <Text
              size={textSize}
              weight={o.value === value ? 'medium' : 'regular'}
              className="shrink"
            >
              {o.label}
            </Text>
            {o.value === value ? <Icon icon={Check} size={18} color="primary" /> : null}
          </Pressable>
        )}
      />
    </>
  );
}

// ---- Tables -------------------------------------------------------------------------------

export interface Col {
  label: string;
  /** Share of the width (the mockup's percentages). */
  w: number;
  right?: boolean;
}

function Cells({
  cols,
  cells,
  strong,
}: {
  cols: readonly Col[];
  cells: readonly ReactNode[];
  strong?: boolean;
}) {
  return cols.map((c, i) => {
    const cell = cells[i];
    return (
      // Numeric flex with a zero basis and the padding inside, so a share is exactly that part of
      // the row (day headings line up with the rows under them) and it holds on Android too.
      <View key={i} style={{ flexGrow: c.w, flexShrink: 1, flexBasis: 0 }} className="min-w-0">
        <View
          className={cn(
            'px-3',
            i === 0 && 'pl-5',
            i === cols.length - 1 && 'pr-5',
            c.right && 'items-end',
          )}
        >
          {typeof cell === 'string' ? (
            <Text
              numberOfLines={1}
              weight={strong ? 'bold' : 'regular'}
              className={cn('text-[14px] leading-5', !strong && 'text-slate-700')}
            >
              {cell}
            </Text>
          ) : (
            cell
          )}
        </View>
      </View>
    );
  });
}

export function TableHead({
  cols,
  header,
}: {
  cols: readonly Col[];
  /** A heading of its own for a column (e.g. one that sorts); undefined = the plain label. */
  header?: (c: Col, index: number) => ReactNode;
}) {
  return (
    <View className="h-10 flex-row items-center bg-slate-50">
      <Cells
        cols={cols}
        cells={cols.map(
          (c, i) =>
            header?.(c, i) ?? (
              <Text
                key={c.label}
                weight="semibold"
                numberOfLines={1}
                className="text-[12px] uppercase leading-4 tracking-[0.5px] text-slate-500"
              >
                {c.label}
              </Text>
            ),
        )}
      />
    </View>
  );
}

export function TableRow({
  cols,
  cells,
  height = 56,
  first,
  onPress,
  button,
  checked,
  disabled,
  label,
  testID,
}: {
  cols: readonly Col[];
  cells: readonly ReactNode[];
  height?: number;
  /** No line above (a table without its own header). */
  first?: boolean;
  onPress?: () => void;
  /** Announce the row as a button. Only for rows without buttons in their cells. */
  button?: boolean;
  /** Set on rows that tick: the whole row is the checkbox. */
  checked?: boolean;
  disabled?: boolean;
  label?: string;
  testID?: string;
}) {
  const cls = cn('flex-row items-center py-1.5', !first && 'border-t border-slate-100');
  const body = <Cells cols={cols} cells={cells} />;
  return onPress ? (
    <Pressable
      testID={testID}
      accessibilityRole={checked !== undefined ? 'checkbox' : button ? 'button' : undefined}
      accessibilityState={checked === undefined ? undefined : { checked, disabled: !!disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      className={cn(cls, 'hover:bg-slate-50 active:bg-slate-50')}
      style={{ minHeight: height }}
    >
      {body}
    </Pressable>
  ) : (
    <View testID={testID} className={cls} style={{ minHeight: height }}>
      {body}
    </View>
  );
}

/** A heading inside a table (a day, a group): slate-50, 44px, with its own cells. */
export function TableGroup({ cols, cells }: { cols: readonly Col[]; cells: readonly ReactNode[] }) {
  return (
    <View className="h-11 flex-row items-center border-t border-slate-200 bg-slate-50">
      <Cells cols={cols} cells={cells} />
    </View>
  );
}

/** Totals row: slate-50, 52px, ruled on top. */
export function TableFoot({
  cols,
  cells,
  testID,
}: {
  cols: readonly Col[];
  cells: readonly ReactNode[];
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      className="min-h-[52px] flex-row items-center border-t border-slate-200 bg-slate-50"
    >
      <Cells cols={cols} cells={cells} strong />
    </View>
  );
}

/** The ⋯ button at the end of a table row (RowMenu `buttonClassName`). */
export const MENU_BUTTON =
  'h-9 w-9 items-center justify-center rounded-[10px] hover:bg-slate-100 active:bg-slate-100';

/** Name in bold with a grey line under it. */
export function TwoLine({ title, sub, plain }: { title: string; sub?: string; plain?: boolean }) {
  return (
    <View className="min-w-0 max-w-full">
      <Text
        weight={plain ? 'regular' : 'semibold'}
        numberOfLines={1}
        className="text-[14px] leading-5"
      >
        {title}
      </Text>
      {sub ? (
        <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/** Phone row: name and a grey line, the amount (or a pill) on the right. 64px. */
export function ListRow({
  title,
  sub,
  right,
  lead,
  first,
  compact,
  indent = 0,
  onPress,
  testID,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  lead?: ReactNode;
  first?: boolean;
  /** 52px, for short lists of names. */
  compact?: boolean;
  /** Levels under a parent row. */
  indent?: number;
  onPress?: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      onPress={onPress}
      className={cn(
        'flex-row items-center gap-3 px-4 active:bg-slate-50',
        compact ? 'min-h-[52px] py-1.5' : 'min-h-16 py-2.5',
        !first && 'border-t border-slate-100',
      )}
    >
      {lead}
      <View className="min-w-0 flex-1" style={{ paddingLeft: indent * 16 }}>
        <Text weight="semibold" numberOfLines={1} className="text-[15px] leading-[22px]">
          {title}
        </Text>
        {sub ? (
          <Text numberOfLines={1} className="text-[13px] leading-[18px] text-slate-500">
            {sub}
          </Text>
        ) : null}
      </View>
      {right ? <View className="shrink-0">{right}</View> : null}
    </Pressable>
  );
}

/** Phone line in a small sum: label left, amount right, the last one shaded. */
export function ListLine({
  label,
  value,
  strong,
  first,
}: {
  label: string;
  value: Paisa;
  strong?: boolean;
  first?: boolean;
}) {
  return (
    <View
      className={cn(
        'min-h-11 flex-row items-center gap-3 px-4',
        !first && 'border-t border-slate-100',
        strong && 'bg-slate-50',
      )}
    >
      <Text
        weight={strong ? 'bold' : 'regular'}
        className={cn('min-w-0 flex-1 text-[15px] leading-5', !strong && 'text-slate-700')}
      >
        {label}
      </Text>
      <Amount value={value} strong={strong} className="text-[15px]" />
    </View>
  );
}

// ---- Notes --------------------------------------------------------------------------------

const NOTE: Record<
  'info' | 'warn' | 'error' | 'ok',
  { box: string; fg: string; raw: string; icon: LucideIcon }
> = {
  info: {
    box: 'border-blue-200 bg-blue-50',
    fg: 'text-blue-900',
    raw: '#1e3a8a',
    icon: Info,
  },
  warn: {
    box: 'border-amber-200 bg-amber-50',
    fg: 'text-amber-900',
    raw: '#78350f',
    icon: TriangleAlert,
  },
  error: {
    box: 'border-red-200 bg-red-50',
    fg: 'text-red-800',
    raw: '#991b1b',
    icon: TriangleAlert,
  },
  ok: {
    box: 'border-green-200 bg-green-50',
    fg: 'text-green-800',
    raw: '#166534',
    icon: CheckCircle2,
  },
};

export function Note({
  tone = 'info',
  title,
  text,
  action,
  testID,
}: {
  tone?: keyof typeof NOTE;
  title?: string;
  text?: string;
  action?: ReactNode;
  testID?: string;
}) {
  const n = NOTE[tone];
  return (
    <View
      testID={testID}
      accessibilityRole={tone === 'warn' || tone === 'error' ? 'alert' : undefined}
      className={cn(
        'flex-row gap-2.5 rounded-[10px] border px-4 py-3',
        title && text ? 'items-start' : 'items-center',
        n.box,
      )}
    >
      <Icon icon={n.icon} size={18} rawColor={n.raw} />
      <View className="min-w-0 flex-1">
        {title ? (
          <Text weight="semibold" className={cn('text-[14px] leading-5', n.fg)}>
            {title}
          </Text>
        ) : null}
        {text ? <Text className={cn('text-[14px] leading-5', n.fg)}>{text}</Text> : null}
      </View>
      {action}
    </View>
  );
}

/** Quiet red button for a delete that asks first: red label, pale red border. */
export function DangerButton({
  label,
  icon,
  disabled,
  onPress,
  testID,
}: {
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      className={cn(
        'shrink-0 flex-row items-center justify-center gap-2 rounded-[12px] border border-red-200 bg-white px-4 hover:bg-red-50 active:bg-red-50',
        phone ? 'h-12' : 'h-10',
        disabled && 'opacity-50',
      )}
    >
      {icon ? <Icon icon={icon} size={18} rawColor="#b91c1c" /> : null}
      <Text weight="semibold" className="text-[15px] leading-5 text-red-700">
        {label}
      </Text>
    </Pressable>
  );
}

// ---- Dialog -------------------------------------------------------------------------------

export function FinanceDialog({
  open,
  onClose,
  title,
  sub,
  lead,
  width = 560,
  phoneFull = false,
  busy,
  footerLeft,
  footer,
  children,
  testID,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: string;
  /** Beside the title, e.g. an icon tile (not on full-screen phones). */
  lead?: ReactNode;
  width?: number;
  /** Phones: a full screen with ✕ in a top bar (long forms) instead of a bottom sheet. */
  phoneFull?: boolean;
  /** While saving: the backdrop, ✕ and Android back don't close it. */
  busy?: boolean;
  /** Quiet or destructive action kept apart on the left (below the others on phones). */
  footerLeft?: ReactNode;
  /** Actions, main one last; phones stack them with the main one on top. */
  footer?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const phone = useBreakpoint() === 'mobile';
  // Keep the last open content on screen while the dialog fades out.
  const last = useRef({ title, sub, lead, footerLeft, footer, children });
  if (open) last.current = { title, sub, lead, footerLeft, footer, children };
  const c = last.current;
  const close = busy ? () => {} : onClose;
  const full = phone && phoneFull;
  return (
    <AnimatedModal
      visible={open}
      onRequestClose={close}
      variant={phone ? 'sheet' : 'center'}
      fullScreen={full}
      scrimOpacity={0.45}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
        className={cn('flex-1', phone ? 'justify-end' : 'items-center justify-center p-6')}
      >
        <Pressable accessibilityLabel="Close dialog" className="absolute inset-0" onPress={close} />
        <View
          testID={testID}
          accessibilityViewIsModal
          className={cn(
            'w-full overflow-hidden bg-white',
            full ? 'flex-1' : phone ? 'max-h-[92%] rounded-t-[20px]' : 'max-h-[92%] rounded-[16px]',
          )}
          style={{
            maxWidth: phone ? undefined : width,
            paddingTop: full ? insets.top : 0,
            boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
          }}
        >
          {full ? (
            <View className="h-14 flex-row items-center gap-1 border-b border-slate-200 pl-1.5 pr-4">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                onPress={close}
                className="h-11 w-11 items-center justify-center rounded-lg active:bg-slate-100"
              >
                <Icon icon={XIcon} size={22} rawColor="#0f172a" />
              </Pressable>
              <View className="min-w-0 flex-1 pl-0.5">
                <Text
                  weight="semibold"
                  accessibilityRole="header"
                  numberOfLines={1}
                  className="text-[17px] leading-[22px]"
                >
                  {c.title}
                </Text>
                {c.sub ? (
                  <Text numberOfLines={1} className="text-[12px] leading-4 text-slate-500">
                    {c.sub}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : (
            <>
              {phone ? (
                <View className="mt-2.5 h-1 w-10 self-center rounded-full bg-slate-300" />
              ) : null}
              <View
                className={cn(
                  'flex-row items-start gap-3',
                  phone ? 'px-4 pt-3' : 'pb-1 pl-5 pr-4 pt-5',
                )}
              >
                {c.lead}
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text
                    weight="bold"
                    accessibilityRole="header"
                    className="text-[18px] leading-[26px]"
                  >
                    {c.title}
                  </Text>
                  {c.sub ? (
                    <Text className="text-[14px] leading-5 text-slate-500">{c.sub}</Text>
                  ) : null}
                </View>
                {phone ? null : <CloseButton onPress={close} />}
              </View>
            </>
          )}
          <KeyboardAwareScrollView
            frame={full ? 'fill' : 'shrink'}
            contentContainerClassName={cn(
              'gap-4',
              full ? 'p-4' : phone ? 'px-4 pb-4 pt-3' : 'px-5 pb-5 pt-4',
            )}
          >
            <FormChain>{c.children}</FormChain>
          </KeyboardAwareScrollView>
          {c.footer || c.footerLeft ? (
            <View
              className={cn(
                'gap-2 border-t border-slate-100',
                phone ? 'flex-col-reverse px-4 pt-3' : 'flex-row items-center px-5 py-4',
              )}
              style={phone ? { paddingBottom: insets.bottom + 16 } : undefined}
            >
              {c.footerLeft}
              {phone ? null : <View className="flex-1" />}
              {c.footer}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </AnimatedModal>
  );
}

/** Usual form footer: Cancel (✕ does it on full-screen phones) and the main button. */
export function FormFooter({
  label,
  busy,
  disabled,
  onSubmit,
  onCancel,
  cancelLabel = 'Cancel',
  children,
  testID,
}: {
  label: string;
  busy?: boolean;
  disabled?: boolean;
  onSubmit: () => void;
  /** Leave out where the phone screen already has ✕. */
  onCancel?: () => void;
  cancelLabel?: string;
  /** Phones: a line above the button. */
  children?: ReactNode;
  testID?: string;
}) {
  const phone = useBreakpoint() === 'mobile';
  return (
    <>
      {onCancel ? (
        <Button
          variant="outline"
          size={phone ? 'lg' : 'default'}
          label={cancelLabel}
          onPress={onCancel}
          disabled={busy}
        />
      ) : null}
      <Button
        size={phone ? 'lg' : 'default'}
        label={busy ? 'Saving…' : label}
        onPress={onSubmit}
        disabled={busy || disabled}
        testID={testID}
      />
      {children}
    </>
  );
}
