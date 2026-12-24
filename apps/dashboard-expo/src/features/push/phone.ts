/**
 * The phone's side of push notifications. Android only (phone.android.ts): the website and iOS get
 * this empty one, and everything about notifications stays hidden there.
 */
import type { PushPermission } from './model';

export interface PushTap {
  url: unknown;
}

export interface PushPhone {
  permission(): Promise<PushPermission>;
  /** Android's own question, when it may still be asked. */
  ask(): Promise<PushPermission>;
  /** This phone's address at Firebase. Rejects while Firebase can't be reached. */
  token(): Promise<string>;
  onNewToken(changed: () => void): () => void;
  /** A notification arrived while the app is open. */
  onArrive(arrived: () => void): () => void;
  /** A notification was tapped, also the tap that started the app. */
  onTap(tapped: (tap: PushTap) => void): () => void;
  openSettings(): Promise<void>;
}

export const pushPhone: PushPhone | null = null;
