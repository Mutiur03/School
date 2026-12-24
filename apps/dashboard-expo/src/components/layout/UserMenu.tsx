/**
 * Account menu (the web dashboard's Power button opens a logout confirmation,
 * components/DeleteConfimation.tsx). Phone: bottom sheet, opened from the navbar avatar
 * (`trigger="avatar"`) or the drawer footer (`trigger="row"`). Tablet and laptop: a popover under
 * the navbar avatar (`placement="dropdown"`), or above the sidebar / rail account button
 * (`placement="dropup"`, `anchorLeft` from the window's left edge).
 * Profile opens the teacher's settings (teachers) or My Profile (students); a placeholder for
 * admins. "Switch school" (school-code installs only) signs out and drops
 * everything cached for the current school.
 * Sized to the nav mockup: the phone sheet has a grab handle, 48px rows with 18px icons and 15px
 * text, and a red "Log out"; popovers are 264px wide with 46px rows on touch, 38px with a mouse.
 * Platform (super-admin) mode: no Profile / Switch school; "App sign-in code" shows the platform
 * access code + QR (it only opens super-admin sign-in from the school-code screen). Logout also
 * forgets the platform choice (signs out, purges platform caches and storage) and returns to the
 * school-code screen.
 */
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Download,
  LogOut,
  Power,
  QrCode,
  RefreshCw,
  ShieldCheck,
  User,
} from '@/components/ui/icons';
import { useGuardedAction, useGuardedNavigate } from '@/navigation/LeaveGuard';
import { linkProps } from '@/navigation/linkProps';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { AnimatedModal } from '@/components/ui/AnimatedModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Icon, type LucideIcon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { useAppUpdate } from '@/features/app-update/AppUpdateProvider';
import { UpdateDot, UpdateMenuRow, useUpdateDot } from '@/features/app-update/indicators';
import { usePush } from '@/features/push/PushProvider';
import { PlatformCodeDialog } from '@/features/platform/PlatformCodeDialog';
import { useSwitchSchool } from '@/school/useSwitchSchool';
import { useSession } from '@/session/ApiProvider';
import { useTenant } from '@/tenant/TenantProvider';
import { cn } from '@/lib/utils';
import { useCoarsePointer } from '@/hooks/useCoarsePointer';
import { accountMenuMetrics, navMetrics } from './nav-metrics';
import { userMenuPosition, type UserMenuPlacement } from './user-menu-position';

const SHEET_SHADOW = '0 -8px 24px -6px rgba(2, 6, 23, 0.25)';
const POPOVER_SHADOW = '0 16px 40px -8px rgba(2, 6, 23, 0.28)';

const sessionsHref = (role: string | undefined, platform: boolean) =>
  platform
    ? '/platform/sessions'
    : role === 'teacher' || role === 'student'
      ? `/${role}/sessions`
      : '/sessions';

const pushHref = (role: string | undefined) =>
  role === 'teacher' || role === 'student' ? `/${role}/notifications` : '/notifications';

function MenuItem({
  icon,
  label,
  value,
  hint,
  disabled,
  destructive,
  onPress,
  href,
  testID,
  metrics,
}: {
  testID?: string;
  metrics: { row: number; font: number; radius: number };
  icon: LucideIcon;
  label: string;
  /** How it stands now, in grey at the end of the row ("On"). */
  value?: string;
  hint?: string;
  disabled?: boolean;
  destructive?: boolean;
  onPress?: () => void;
  href?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="menuitem"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      {...(href && onPress ? linkProps(href, onPress) : { onPress })}
      className={cn(
        'flex-row items-center gap-3 px-2.5',
        disabled ? 'opacity-50' : 'hover:bg-sidebar-accent active:bg-sidebar-accent',
      )}
      style={{ minHeight: metrics.row, borderRadius: metrics.radius }}
    >
      <Icon icon={icon} size={18} color={destructive ? 'destructive' : 'sidebarForeground'} />
      <Text
        color={destructive ? 'destructive' : 'sidebarForeground'}
        className="flex-1"
        style={{ fontSize: metrics.font, lineHeight: 20 }}
      >
        {label}
      </Text>
      {value ? (
        <Text color="mutedForeground" className="text-[14px] leading-5">
          {value}
        </Text>
      ) : null}
      {hint ? <Badge label={hint} variant="secondary" /> : null}
    </Pressable>
  );
}

export function UserMenu({
  placement,
  trigger = 'power',
  anchorLeft = 12,
}: {
  placement: UserMenuPlacement;
  /** power: round Power button. avatar: round account button (navbars, icon rail).
   *  pill: avatar with the user's name (laptop navbar).
   *  row: full-width account row with name and role (drawer and sidebar footer).
   *  rail: 48px button with a 34px avatar (icon rail footer). */
  trigger?: 'power' | 'avatar' | 'pill' | 'row' | 'rail';
  /** `dropup` only: the menu's left edge, in px from the window's left edge. */
  anchorLeft?: number;
}) {
  const [open, setOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const touch = useCoarsePointer();
  const item = accountMenuMetrics(placement, touch);
  const sheet = placement === 'sheet';
  const session = useSession();
  const { branding, resolution } = useTenant();
  const switchSchool = useSwitchSchool();
  const navigate = useGuardedNavigate();
  const guarded = useGuardedAction();
  const platformMode = resolution.source === 'platform';
  // OTA build stamp: "built-in" = the JS shipped in the binary; otherwise the update's short id
  // and publish date (same id/createdAt the publish script prints).
  const { currentlyRunning, isUpdatePending } = Updates.useUpdates();
  const updateStatus = useAppUpdate().status;
  const push = usePush();
  const build = currentlyRunning.isEmbeddedLaunch
    ? 'built-in'
    : `${currentlyRunning.updateId?.slice(0, 8)} · ${currentlyRunning.createdAt?.toLocaleString() ?? ''}`;

  const name =
    session.status === 'authenticated'
      ? (session.user?.name ?? session.user?.username ?? session.user?.email ?? 'Signed in')
      : 'Guest';
  const subtitle =
    session.status === 'authenticated'
      ? (session.user?.role ?? '').replace('_', ' ')
      : session.status === 'unknown'
        ? 'Checking session…'
        : 'Not signed in';

  const openMenu = () => setOpen(true);
  // A newer app build is out: dot on the account button, row at the top of the menu.
  const updateDot = useUpdateDot();
  const accountLabel = updateDot ? 'Open account menu, new version available' : 'Open account menu';

  return (
    <>
      {trigger === 'row' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountLabel}
          testID="user-menu-row"
          onPress={openMenu}
          className={cn(
            'hover:bg-sidebar-accent active:bg-sidebar-accent flex-row items-center gap-3 rounded-[10px] px-2.5',
            open && 'bg-sidebar-accent',
          )}
          style={{ minHeight: navMetrics(touch).accountRow }}
        >
          <View className="bg-muted border-border h-[34px] w-[34px] items-center justify-center rounded-full border">
            <Icon icon={User} size={18} />
            {updateDot ? <UpdateDot /> : null}
          </View>
          <View className="min-w-0 flex-1">
            <Text size="sm" weight="semibold" numberOfLines={1} className="leading-5">
              {name}
            </Text>
            <Text
              size="xs"
              color="mutedForeground"
              numberOfLines={1}
              className="capitalize leading-4"
            >
              {subtitle}
            </Text>
          </View>
          <Icon icon={ChevronUp} size={16} color="mutedForeground" />
        </Pressable>
      ) : trigger === 'rail' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountLabel}
          testID="user-menu-button"
          onPress={openMenu}
          className={cn(
            'hover:bg-sidebar-accent active:bg-sidebar-accent h-12 w-12 items-center justify-center rounded-[10px]',
            open && 'bg-sidebar-accent',
          )}
        >
          <View className="bg-muted border-border h-[34px] w-[34px] items-center justify-center rounded-full border">
            <Icon icon={User} size={18} />
            {updateDot ? <UpdateDot /> : null}
          </View>
        </Pressable>
      ) : trigger === 'pill' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountLabel}
          accessibilityState={{ expanded: open }}
          testID="user-menu-button"
          onPress={openMenu}
          className={cn(
            'hover:bg-sidebar-accent h-11 max-w-56 flex-row items-center gap-2 rounded-full border pl-1.5 pr-3',
            open ? 'border-border bg-sidebar-accent' : 'border-transparent',
          )}
        >
          <View className="bg-muted border-border h-8 w-8 items-center justify-center rounded-full border">
            <Icon icon={User} size={17} />
            {updateDot ? <UpdateDot /> : null}
          </View>
          <Text size="sm" weight="semibold" numberOfLines={1} className="shrink">
            {name}
          </Text>
          <Icon icon={ChevronDown} size={16} color="mutedForeground" />
        </Pressable>
      ) : trigger === 'avatar' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountLabel}
          testID="user-menu-button"
          onPress={openMenu}
          hitSlop={6}
          className="h-11 w-11 items-center justify-center active:opacity-70"
        >
          {/* Phone navbar: 34px avatar; wide navbar: 32px. */}
          <View
            className={cn(
              'bg-muted border-border items-center justify-center rounded-full border',
              sheet ? 'h-[34px] w-[34px]' : 'h-8 w-8',
            )}
          >
            <Icon icon={User} size={sheet ? 18 : 17} />
            {updateDot ? <UpdateDot /> : null}
          </View>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountLabel}
          testID="user-menu-button"
          onPress={openMenu}
          className="bg-popover h-8 w-8 items-center justify-center rounded-full active:opacity-70"
        >
          <Icon icon={Power} size={19} />
          {updateDot ? <UpdateDot /> : null}
        </Pressable>
      )}

      <AnimatedModal
        visible={open}
        variant={placement === 'sheet' ? 'sheet' : 'popover'}
        scrimOpacity={placement === 'sheet' ? 0.4 : 0}
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          accessibilityLabel="Close account menu"
          className="absolute inset-0"
          onPress={() => setOpen(false)}
        />
        <View
          testID="user-menu"
          className={cn(
            'bg-sidebar absolute',
            sheet
              ? 'rounded-t-[16px] px-3 pt-2'
              : 'border-border w-[264px] rounded-[14px] border p-2',
          )}
          style={{
            boxShadow: sheet ? SHEET_SHADOW : POPOVER_SHADOW,
            ...userMenuPosition(placement, insets, anchorLeft),
          }}
        >
          {sheet ? (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              className="bg-control mb-2.5 h-1 w-9 self-center rounded-full"
            />
          ) : null}
          <Text
            color="mutedForeground"
            numberOfLines={1}
            className={cn(
              'text-[13px] leading-[18px]',
              sheet ? 'px-2 pb-2' : 'border-border mb-1 border-b px-2.5 pb-2 pt-1.5',
            )}
          >
            {name} · {branding.shortName ?? branding.displayName}
          </Text>
          <UpdateMenuRow compact={placement !== 'sheet'} onDone={() => setOpen(false)} />
          {platformMode ? null : session.user?.role === 'teacher' ||
            session.user?.role === 'student' ? (
            <MenuItem
              metrics={item}
              icon={User}
              label="Profile"
              href={session.user?.role === 'teacher' ? '/teacher/settings' : '/student/profile'}
              onPress={() => {
                setOpen(false);
                navigate(
                  session.user?.role === 'teacher' ? '/teacher/settings' : '/student/profile',
                );
              }}
            />
          ) : (
            <MenuItem metrics={item} icon={User} label="Profile" hint="Soon" disabled />
          )}
          {session.status === 'authenticated' ? (
            <MenuItem
              metrics={item}
              testID="user-menu-sessions"
              icon={ShieldCheck}
              label="Signed-in devices"
              href={sessionsHref(session.user?.role, platformMode)}
              onPress={() => {
                setOpen(false);
                navigate(sessionsHref(session.user?.role, platformMode));
              }}
            />
          ) : null}
          {push ? (
            <MenuItem
              metrics={item}
              testID="user-menu-notifications"
              icon={Bell}
              label="Notifications"
              value={push.view === 'on' ? 'On' : 'Off'}
              href={pushHref(session.user?.role)}
              onPress={() => {
                setOpen(false);
                navigate(pushHref(session.user?.role));
              }}
            />
          ) : null}
          {platformMode && session.status === 'authenticated' ? (
            <MenuItem
              metrics={item}
              testID="user-menu-platform-code"
              icon={QrCode}
              label="App sign-in code"
              onPress={() => {
                setOpen(false);
                setCodeOpen(true);
              }}
            />
          ) : null}
          {resolution.source === 'school-code' ? (
            <MenuItem
              metrics={item}
              icon={RefreshCw}
              label="Switch school"
              onPress={() => {
                setOpen(false);
                guarded(() => void switchSchool());
              }}
            />
          ) : null}
          <MenuItem
            metrics={item}
            icon={LogOut}
            label="Log out"
            destructive
            disabled={session.status !== 'authenticated'}
            onPress={() => {
              setOpen(false);
              setLogoutOpen(true);
            }}
          />
          {isUpdatePending ? (
            <MenuItem
              metrics={item}
              icon={Download}
              label="Restart to update"
              hint="New"
              onPress={() => guarded(() => void Updates.reloadAsync())}
            />
          ) : null}
          {Updates.isEnabled ? (
            <Text size="xs" color="mutedForeground" className="px-2.5 pt-2">
              v{Constants.expoConfig?.version} · {build}
            </Text>
          ) : null}
          {Platform.OS === 'android' ? (
            <Text size="xs" color="mutedForeground" className="px-2.5 pt-1">
              {updateStatus}
            </Text>
          ) : null}
        </View>
      </AnimatedModal>
      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        title="Log out?"
        message="You will be logged out of your account. Tap Log out to continue."
        confirmLabel="Log out"
        onConfirm={() => {
          setLogoutOpen(false);
          guarded(() => void (platformMode ? switchSchool() : session.signOut()));
        }}
      />
      {platformMode ? (
        <PlatformCodeDialog open={codeOpen} onClose={() => setCodeOpen(false)} />
      ) : null}
    </>
  );
}
