/**
 * Notifications: on or off for this phone, and what it is told about. Opened from the account menu,
 * which only shows it where the phone can get them (usePush()).
 */
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { PageLayout } from '@/components/layout/PageLayout';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Switch';
import { Text } from '@/components/ui/Text';
import { Card } from '@/features/overview/parts';
import { Section } from '@/features/student/parts';
import { useMinWidth } from '@/hooks/useBreakpoint';
import { cn } from '@/lib/utils';
import { NavbarSlot } from '@/navigation/navbar-slot';
import { homeForRole } from '@/navigation/role-routes';
import { useSession } from '@/session/ApiProvider';
import { BellTile } from './PushAskCard';
import { usePush, type Push } from './PushProvider';

const FLEX = { flex: 1 } as const;
const NOTE = 'text-[13px] leading-[18px] text-slate-500';

function Row({
  lead,
  title,
  hint,
  value,
  onChange,
  disabled,
  first = true,
  wide,
  testID,
}: {
  lead?: ReactNode;
  title: string;
  hint: string;
  value: boolean;
  onChange: (next: boolean) => void;
  disabled: boolean;
  first?: boolean;
  wide: boolean;
  testID: string;
}) {
  return (
    <View
      className={cn(
        'min-h-[68px] flex-row items-center gap-3 py-3',
        wide ? 'px-5' : 'px-4',
        !first && 'border-t border-slate-100',
      )}
    >
      {lead}
      <View className="min-w-0 gap-0.5" style={FLEX}>
        <Text weight="semibold" className="text-[15px] leading-5">
          {title}
        </Text>
        <Text className={NOTE}>{hint}</Text>
      </View>
      {/* A Switch without a label puts itself at the top of a row. */}
      <View>
        <Switch
          value={value}
          onChange={onChange}
          disabled={disabled}
          accessibilityLabel={title}
          testID={testID}
        />
      </View>
    </View>
  );
}

function Blocked({ push, wide }: { push: Push; wide: boolean }) {
  return (
    <Card>
      <View className={cn('gap-3.5', wide ? 'p-5' : 'p-4')} testID="push-blocked">
        <View className="flex-row items-start gap-3">
          <BellTile tone="amber" />
          <View className="min-w-0 gap-0.5" style={FLEX}>
            <Text
              weight="semibold"
              accessibilityRole="header"
              className="text-[16px] leading-[22px]"
            >
              {`Blocked in your ${push.device}’s settings`}
            </Text>
            <Text className="text-[14px] leading-5 text-slate-500">
              {`This ${push.device} isn’t letting the app send notifications. Allow them there, then come back.`}
            </Text>
          </View>
        </View>
        <Button
          size="lg"
          className={wide ? 'self-start' : undefined}
          label={`Open ${push.device} settings`}
          onPress={push.openSettings}
          testID="push-open-settings"
        />
      </View>
    </Card>
  );
}

function Choices({ push, wide }: { push: Push; wide: boolean }) {
  const [asking, setAsking] = useState(false);
  const on = push.view === 'on';
  const waiting = push.busy || asking;
  const flip = (next: boolean) => {
    if (!next) return void push.turnOff();
    setAsking(true);
    void push.turnOn().finally(() => setAsking(false));
  };
  return (
    <>
      <Card>
        <Row
          lead={<BellTile tone={on ? 'green' : 'grey'} />}
          title={`Notifications on this ${push.device}`}
          hint={on ? 'On' : 'Off'}
          value={on}
          onChange={flip}
          disabled={waiting}
          wide={wide}
          testID="push-switch"
        />
      </Card>
      {on ? (
        <>
          <Section title="Tell me about" wide={wide}>
            {push.rows.map((r, i) => (
              <Row
                key={r.kind}
                title={r.label}
                hint={r.hint}
                value={push.isOn(r.kind)}
                onChange={(next) => void push.setKind(r.kind, next)}
                disabled={waiting}
                first={i === 0}
                wide={wide}
                testID={`push-kind-${r.kind}`}
              />
            ))}
          </Section>
          <Text className={NOTE}>
            {`These choices are for this ${push.device} only. Notifications stop here when you log out.`}
          </Text>
        </>
      ) : (
        <Text className={NOTE}>
          {`Turn this on to pick what this ${push.device} tells you about.`}
        </Text>
      )}
    </>
  );
}

export function PushScreen() {
  const push = usePush();
  const { user } = useSession();
  const router = useRouter();
  const wide = useMinWidth('md');
  return (
    <PageLayout title="Notifications" hideHeader>
      <NavbarSlot
        back={{
          label: 'Back',
          onPress: () =>
            router.canGoBack() ? router.back() : router.replace(homeForRole(user?.role) ?? '/'),
        }}
        heading={{ title: 'Notifications' }}
        hideTabs
      />
      <View className={wide ? 'gap-6' : 'gap-5'}>
        {!push ? (
          <Text className="text-[14px] leading-5 text-slate-500">
            Notifications work in the school’s Android app.
          </Text>
        ) : push.view === 'blocked' ? (
          <Blocked push={push} wide={wide} />
        ) : (
          <Choices push={push} wide={wide} />
        )}
      </View>
    </PageLayout>
  );
}
