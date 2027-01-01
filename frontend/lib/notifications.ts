/** Window event fired after notifications are marked read so the bell refreshes. */
export const NOTIFICATIONS_CHANGED_EVENT = "campus-chronicle:notifications-changed";

/** Tell any mounted notification bell to re-fetch its unread count. */
export function notifyNotificationsChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}
