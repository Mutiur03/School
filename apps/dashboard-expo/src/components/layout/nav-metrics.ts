/**
 * Sizes from the nav mockup ("School app mobile navbar and sidebar"), in px. Two densities:
 * touch (phones, tablets, any coarse pointer) and pointer (laptop with a mouse). Kept free of
 * React Native so the node tests can check them.
 */
import type { ControlSize } from '@/components/ui/control-spec';
import type { UserMenuPlacement } from './user-menu-position';

export interface NavMetrics {
  /** Top-level link or dropdown row. */
  row: number;
  /** Link inside a dropdown, and a search hit. */
  child: number;
  /** Vertical padding inside a child row (its label can sit over a dropdown hint). */
  childPadY: number;
  font: number;
  childFont: number;
  /** Icon rail buttons. */
  railButton: number;
  /** Account row in the sidebar and drawer footer. */
  accountRow: number;
}

const TOUCH: NavMetrics = {
  row: 44,
  child: 42,
  childPadY: 4,
  font: 15,
  childFont: 14.5,
  railButton: 44,
  accountRow: 52,
};

const POINTER: NavMetrics = {
  row: 38,
  child: 34,
  childPadY: 3,
  font: 14,
  childFont: 13.5,
  railButton: 38,
  accountRow: 48,
};

export function navMetrics(touch: boolean): NavMetrics {
  return touch ? TOUCH : POINTER;
}

/**
 * Menu search field size (Input `variant="menu"`): md 40px in the phone drawer, lg 42px on
 * tablets, sm 36px with a mouse.
 */
export function navSearchSize(touch: boolean, phone: boolean): ControlSize {
  if (!touch) return 'sm';
  return phone ? 'md' : 'lg';
}

/** Account menu rows: 48px in the phone sheet, 46px in a touch popover, 38px with a mouse. */
export function accountMenuMetrics(
  placement: UserMenuPlacement,
  touch: boolean,
): { row: number; font: number; radius: number } {
  if (placement === 'sheet') return { row: 48, font: 15, radius: 10 };
  return touch ? { row: 46, font: 15, radius: 8 } : { row: 38, font: 14, radius: 8 };
}
