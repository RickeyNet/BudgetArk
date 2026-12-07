/**
 * BudgetArk - Back button stand-in (desktop / web)
 * File: src/platform/web/backHandler.ts
 *
 * There is no hardware back button on a desktop. react-native-web's
 * version logs an error every time a listener is added; this one is
 * simply quiet. Escape closes modals through Modal's own onRequestClose.
 */

export const BackHandler = {
  exitApp: (): void => {},
  addEventListener: (): { remove: () => void } => ({ remove: () => {} }),
  removeEventListener: (): void => {},
};

export default BackHandler;
