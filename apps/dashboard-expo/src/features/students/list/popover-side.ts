/**
 * Which side of its button a menu opens on: the preferred side when it fits, else the other side
 * when it fits there, else the roomier one (the menu scrolls).
 */
export function opensAbove(height: number, roomAbove: number, roomBelow: number, prefer = false) {
  if (height <= (prefer ? roomAbove : roomBelow)) return prefer;
  if (height <= (prefer ? roomBelow : roomAbove)) return !prefer;
  return roomAbove > roomBelow;
}
