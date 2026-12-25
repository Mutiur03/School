/**
 * Minimal stand-in for react-hot-toast (used by every web admin page): `toast.success` /
 * `toast.error` show a small card at the bottom for a few seconds. Plain React context, no
 * global store.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Animated, Easing, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { setPdfNoticeSink } from '@/lib/files/pdf-notice';
import { cn } from '@/lib/utils';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import { CheckCircle2, XCircle } from './icons';
import { Text } from './Text';
import { tw } from '@/theme/tokens';

type Kind = 'success' | 'error';
/** Optional one-tap follow-up on a toast (e.g. "Download"). Tapping it also dismisses the toast. */
export interface ToastAction {
  label: string;
  onPress: () => void;
}
interface ToastItem {
  id: number;
  kind: Kind;
  message: string;
  action?: ToastAction;
  /** Fading out; removed when that ends. */
  leaving?: boolean;
}
export interface ToastApi {
  success: (message: string, action?: ToastAction) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
const DURATION_MS = 3_500;

/** Rises and fades in, drops and fades out. */
function ToastMotion({
  leaving = false,
  onGone,
  children,
}: {
  leaving?: boolean;
  onGone: () => void;
  children: ReactNode;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReducedMotion();
  const gone = useRef(onGone);
  gone.current = onGone;
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: leaving ? 0 : 1,
      duration: reduceMotion ? 0 : leaving ? 160 : 220,
      easing: leaving ? Easing.in(Easing.cubic) : Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start(({ finished }) => {
      if (finished && leaving) gone.current();
    });
    return () => animation.stop();
  }, [leaving, progress, reduceMotion]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  return (
    <Animated.View
      pointerEvents={leaving ? 'none' : 'box-none'}
      style={{ maxWidth: '100%', opacity: progress, transform: [{ translateY }] }}
    >
      {children}
    </Animated.View>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const insets = useSafeAreaInsets();
  const { shadows } = useTheme();

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
  }, []);
  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);
  const push = useCallback(
    (kind: Kind, message: string, action?: ToastAction) => {
      const id = nextId.current++;
      setItems((prev) => [...prev.slice(-2), { id, kind, message, action }]);
      setTimeout(() => dismiss(id), DURATION_MS);
    },
    [dismiss],
  );
  const api = useMemo<ToastApi>(
    () => ({
      success: (m, action) => push('success', m, action),
      error: (m) => push('error', m),
    }),
    [push],
  );
  // The central PDF helper's notices (e.g. no PDF viewer installed) show as toasts.
  useEffect(() => {
    setPdfNoticeSink((m) => push('error', m));
    return () => setPdfNoticeSink(null);
  }, [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <View
        pointerEvents="box-none"
        className="absolute left-0 right-0 items-center gap-2 px-4"
        style={{ bottom: 24 + insets.bottom }}
      >
        {items.map((t) => (
          <ToastMotion key={t.id} leaving={t.leaving} onGone={() => remove(t.id)}>
            <View
              testID={`toast-${t.kind}`}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              className={cn(
                'border-border bg-popover max-w-md flex-row items-center gap-2 rounded-lg border px-4 py-3',
              )}
              style={{ boxShadow: shadows.popover }}
            >
              <Icon
                icon={t.kind === 'success' ? CheckCircle2 : XCircle}
                size={16}
                rawColor={t.kind === 'success' ? tw.emerald700 : tw.red800}
              />
              <Text size="sm" className="shrink">
                {t.message}
              </Text>
              {t.action ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t.action.label}
                  testID={`toast-action-${t.id}`}
                  hitSlop={8}
                  onPress={() => {
                    dismiss(t.id);
                    t.action?.onPress();
                  }}
                  className="ml-1 active:opacity-70"
                >
                  <Text size="sm" weight="semibold" color="primary">
                    {t.action.label}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </ToastMotion>
        ))}
      </View>
    </ToastContext.Provider>
  );
}

const noop: ToastApi = { success: () => {}, error: () => {} };

export function useToast(): ToastApi {
  return useContext(ToastContext) ?? noop;
}
