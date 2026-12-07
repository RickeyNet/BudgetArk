/**
 * BudgetArk - Notifications stand-in (desktop / web)
 * File: src/platform/web/notifications.ts
 *
 * The phones' reminders are scheduled with the operating system and fire
 * whether or not the app is open. A desktop app can only notify while it
 * is running, so a "bill due tomorrow" reminder would arrive on some days
 * and not others. Reminders are therefore off on desktop (the settings
 * for them are hidden - see platform/reminderSupport.ts), and this
 * stand-in makes that true underneath as well: permission is never
 * granted and cannot be asked for, nothing is ever scheduled, and no
 * browser notification API is touched.
 *
 * The shared reminder hosts keep running unchanged; with permission
 * refused they schedule nothing.
 */

type PermissionStatus = {
  granted: boolean;
  canAskAgain: boolean;
  status: "denied";
};

const REFUSED: PermissionStatus = {
  granted: false,
  canAskAgain: false,
  status: "denied",
};

export const AndroidImportance = { DEFAULT: 3 } as const;
export const SchedulableTriggerInputTypes = { DATE: "date" } as const;

export const getPermissionsAsync = async (): Promise<PermissionStatus> => REFUSED;
export const requestPermissionsAsync = async (): Promise<PermissionStatus> => REFUSED;

export const getAllScheduledNotificationsAsync = async (): Promise<never[]> => [];
export const cancelScheduledNotificationAsync = async (): Promise<void> => {};
export const setNotificationChannelAsync = async (): Promise<null> => null;
export const setNotificationHandler = (): void => {};

/** Unreachable while permission is refused; refuses loudly if it ever is not. */
export const scheduleNotificationAsync = async (): Promise<never> => {
  throw new Error("Reminders are not available on desktop");
};

export const addNotificationResponseReceivedListener = (): {
  remove: () => void;
} => ({ remove: () => {} });
export const getLastNotificationResponseAsync = async (): Promise<null> => null;
