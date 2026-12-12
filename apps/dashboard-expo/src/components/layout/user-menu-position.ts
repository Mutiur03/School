/**
 * Where the account menu panel sits. Returned as a style object with only the keys that apply:
 * on native, a key set to `undefined` in the style prop overrides the same key from className
 * (e.g. `bottom-0`), so the phone sheet would lose its bottom/left anchors and float at the top.
 */
export type UserMenuPlacement = 'dropdown' | 'dropup' | 'sheet';

export type UserMenuPosition = {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  paddingBottom?: number;
};

export function userMenuPosition(
  placement: UserMenuPlacement,
  insets: { top: number; bottom: number },
  anchorLeft: number,
): UserMenuPosition {
  switch (placement) {
    case 'sheet':
      // Pinned to the bottom edge, full width, clear of the home indicator.
      return { left: 0, right: 0, bottom: 0, paddingBottom: 16 + insets.bottom };
    case 'dropdown':
      // Just under the 64px wide navbar, clear of the status bar.
      return { top: 60 + insets.top, right: 16 };
    case 'dropup':
      // Just above the 68px sidebar / rail footer.
      return { bottom: 72 + insets.bottom, left: anchorLeft };
  }
}
