/**
 * Lets a page put a back arrow, one main action and a short note into the tablet and laptop navbar (and a ⋯
 * actions button into the phone navbar), as the redesign mockups do (notices: "New notice" on the right of the bar, a back arrow before the
 * title when a notice is open on tablet portrait). Phones keep their own navbar; pages there use
 * a floating button or a full-screen view instead.
 *
 * A page renders <NavbarSlot back={...} action={...} />; it renders nothing itself and clears the
 * slot when it unmounts. Callbacks are read from a ref, so a page can pass new functions on every
 * render without the navbar re-registering.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { LucideIcon } from '@/components/ui/icons';

export interface NavbarBack {
  label: string;
  onPress: () => void;
}

export interface NavbarAction {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  testID?: string;
}

interface Slot {
  back?: NavbarBack;
  action?: NavbarAction;
  /** A short grey line on the right of the bar (App usage: "All schools · updated 2 minutes ago"). */
  note?: string;
  /**
   * Phones only: a ⋯ button beside the title for the page's extra actions (Attendance: running
   * away check, past days, export). The label is read out; the icon is ⋯ unless the page gives
   * one (Results: a download icon for its Downloads sheet).
   */
  more?: NavbarAction;
  /**
   * Phones only: hide the bottom tabs while the page docks its own bar there (Marks entry's
   * "Discard / Save marks" bar while there are unsaved marks).
   */
  hideTabs?: boolean;
  /**
   * Phones only, with `back`: the page is one step in (Collect fees: the picked student), so the
   * bar shows a back arrow and this title in place of the menu button and the page's name.
   */
  heading?: { title: string; sub?: string };
  /** Super admin pages: the page's own name when the menu has none (one school, New school). */
  title?: string;
  /** Super admin pages, phones: the line under the title. */
  sub?: string;
  /** Super admin pages, tablets and laptops: "Schools / Padma School" above the title. */
  crumb?: { parent: string; name: string; onPress: () => void };
}

const Ctx = createContext<{ slot: Slot; setSlot: (s: Slot) => void } | null>(null);

export function NavbarSlotProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<Slot>({});
  const value = useMemo(() => ({ slot, setSlot }), [slot]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** What the current page put in the navbar (empty outside a provider). */
export function useNavbarSlot(): Slot {
  return useContext(Ctx)?.slot ?? {};
}

export function NavbarSlot({
  back,
  action,
  note,
  more,
  hideTabs,
  heading,
  title,
  sub,
  crumb,
}: Slot) {
  const ctx = useContext(Ctx);
  const setSlot = ctx?.setSlot;
  const latest = useRef({ back, action, more, crumb });
  latest.current = { back, action, more, crumb };
  const moreLabel = more?.label;
  const moreTestID = more?.testID;
  const moreIcon = more?.icon;
  const backLabel = back?.label;
  const actionLabel = action?.label;
  const actionIcon = action?.icon;
  const actionTestID = action?.testID;
  const headTitle = heading?.title;
  const headSub = heading?.sub;
  const crumbParent = crumb?.parent;
  const crumbName = crumb?.name;

  useEffect(() => {
    if (!setSlot) return;
    setSlot({
      back:
        backLabel !== undefined
          ? { label: backLabel, onPress: () => latest.current.back?.onPress() }
          : undefined,
      action:
        actionLabel !== undefined
          ? {
              label: actionLabel,
              icon: actionIcon,
              testID: actionTestID,
              onPress: () => latest.current.action?.onPress(),
            }
          : undefined,
      note,
      more:
        moreLabel !== undefined
          ? {
              label: moreLabel,
              icon: moreIcon,
              testID: moreTestID,
              onPress: () => latest.current.more?.onPress(),
            }
          : undefined,
      hideTabs,
      heading: headTitle !== undefined ? { title: headTitle, sub: headSub } : undefined,
      title,
      sub,
      crumb:
        crumbParent !== undefined
          ? {
              parent: crumbParent,
              name: crumbName ?? '',
              onPress: () => latest.current.crumb?.onPress(),
            }
          : undefined,
    });
  }, [
    setSlot,
    backLabel,
    actionLabel,
    actionIcon,
    actionTestID,
    note,
    moreLabel,
    moreTestID,
    moreIcon,
    hideTabs,
    headTitle,
    headSub,
    title,
    sub,
    crumbParent,
    crumbName,
  ]);

  useEffect(() => (setSlot ? () => setSlot({}) : undefined), [setSlot]);
  return null;
}
