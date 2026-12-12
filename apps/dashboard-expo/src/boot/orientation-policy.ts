/**
 * Phones are held in portrait; tablets (and unfolded foldables) rotate freely. A device counts as
 * a tablet when its shorter screen side is at least 600dp, Android's usual tablet threshold
 * (sw600dp). Measured on the physical screen, so split-screen or a rotated start doesn't change it.
 */
export const TABLET_MIN_SHORT_SIDE = 600;

export function isPhoneScreen(width: number, height: number): boolean {
  return Math.min(width, height) < TABLET_MIN_SHORT_SIDE;
}
