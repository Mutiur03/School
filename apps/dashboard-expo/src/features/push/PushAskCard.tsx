/** "Get notifications on this phone?" on Home, until they answer it (usePush().asking). */
import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Bell } from '@/components/ui/icons';
import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { Card } from '@/features/overview/parts';
import { cn } from '@/lib/utils';
import { usePush } from './PushProvider';

const FLEX = { flex: 1 } as const;

export function BellTile({ tone }: { tone: 'dark' | 'green' | 'grey' | 'amber' }) {
  const [box, color] = {
    dark: ['bg-slate-100', '#0f172a'],
    green: ['bg-emerald-50', '#065f46'],
    grey: ['bg-slate-100', '#64748b'],
    amber: ['bg-amber-50', '#973c00'],
  }[tone];
  return (
    <View className={cn('h-10 w-10 shrink-0 items-center justify-center rounded-[10px]', box)}>
      <Icon icon={Bell} size={20} rawColor={color} />
    </View>
  );
}

export function PushAskCard({ wide }: { wide: boolean }) {
  const push = usePush();
  const [waiting, setWaiting] = useState(false);
  if (!push?.asking) return null;
  const turnOn = () => {
    setWaiting(true);
    void push.turnOn().finally(() => setWaiting(false));
  };
  // Phones: two buttons of equal width under the text. Wider: beside it, as wide as their labels.
  const button = wide ? undefined : FLEX;
  return (
    <Card>
      <View
        testID="push-ask"
        className={wide ? 'flex-row items-center gap-4 px-5 py-4' : 'gap-3.5 p-4'}
      >
        <View className="min-w-0 flex-row items-start gap-3" style={wide ? FLEX : undefined}>
          <BellTile tone="dark" />
          <View className="min-w-0 gap-0.5" style={FLEX}>
            <Text
              weight="semibold"
              accessibilityRole="header"
              className="text-[16px] leading-[22px]"
            >
              {`Get notifications on this ${push.device}?`}
            </Text>
            <Text className="text-[14px] leading-5 text-slate-500">
              Hear about new notices, even when the app is closed.
            </Text>
          </View>
        </View>
        <View className="flex-row gap-2">
          <View style={button}>
            <Button
              variant="outline"
              size="lg"
              label="Not now"
              disabled={waiting}
              onPress={push.notNow}
              testID="push-not-now"
            />
          </View>
          <View style={button}>
            <Button
              size="lg"
              label="Turn on"
              disabled={waiting}
              onPress={turnOn}
              testID="push-turn-on"
            />
          </View>
        </View>
      </View>
    </Card>
  );
}
