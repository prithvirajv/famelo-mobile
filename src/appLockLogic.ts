// App lock (opt-in, per phone): Face ID, fingerprint or the phone's passcode is asked for when the app opens and when it comes back after being away
// a while. Pure rules only: the screen asks the phone (expo-local-authentication) and keeps the setting in AsyncStorage on this phone, not on the server.

// Short trips out of the app (the photo picker, the share sheet, a permission dialog) should not lock it.
export const APP_LOCK_GRACE_SECONDS = 60;
export const APP_LOCK_STORAGE_KEY = "famelo-app-lock";

// Whether the app should lock when it comes back to the front. backgroundedAt is when it last went to the background (null if it never did).
export function shouldLockOnReturn(enabled: boolean, backgroundedAt: number | null, now: number, graceSeconds = APP_LOCK_GRACE_SECONDS): boolean {
  if (!enabled || backgroundedAt === null) return false;
  return now - backgroundedAt >= graceSeconds * 1000;
}

export type LockSupport = { hasHardware: boolean; enrolled: boolean };

// What Profile says about turning the lock on, or "" when it can be turned on.
export function lockUnavailableReason(support: LockSupport): string {
  if (!support.hasHardware) return "This phone has no Face ID, fingerprint or screen lock to use.";
  if (!support.enrolled) return "Set up Face ID, a fingerprint or a screen lock passcode in your phone's settings first.";
  return "";
}

export const parseAppLockSetting = (stored: string | null | undefined): boolean => stored === "on";

// While the lock is on, the app hides its content as soon as it is no longer the front app, so the phone's app switcher shows a blank card instead of
// balances. (iOS reports "inactive" just before the snapshot; Android goes straight to "background".)
export const shouldCoverScreen = (enabled: boolean, appState: string): boolean => enabled && appState !== "active";
