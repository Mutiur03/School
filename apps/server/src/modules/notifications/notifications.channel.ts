/** Redis channel. Published when a notification settles; the progress gateway pushes it to those users' sockets. */
export const NOTIFICATIONS_CHANNEL = 'notifications:changed';

export type NotificationsChangedMessage = {
  schoolId: number;
  users: { role: string; id: number }[];
};
