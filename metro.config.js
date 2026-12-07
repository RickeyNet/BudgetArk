/**
 * BudgetArk - Metro config
 *
 * Default Expo config plus one desktop-only rule: on the `web` platform (the
 * bundle the Windows/Linux Electron shell loads) the native-only packages
 * below resolve to stand-ins in src/platform/web/. iOS and Android bundles
 * never take this branch, so phone builds resolve exactly as before.
 *
 * Aliasing here (rather than `.web.ts` siblings of the importing files) is
 * deliberate for encryptedStorage: it keeps ONE copy of the storage/crypto
 * envelope code on every platform, so the on-disk format cannot drift
 * between phone and desktop. Only the two leaf modules under it change.
 */
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// desktop/ is a separate project with its own node_modules (Electron) and
// build output. Metro must never crawl or bundle it into a phone build.
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const desktopDir = new RegExp(
  `^${escapeRegExp(path.join(__dirname, "desktop") + path.sep)}`
);
const existingBlockList = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(existingBlockList)
    ? existingBlockList
    : existingBlockList
      ? [existingBlockList]
      : []),
  desktopDir,
];

const shim = (file) => path.join(__dirname, "src", "platform", "web", file);

const WEB_SHIMS = {
  "react-native-quick-crypto": shim("quickCryptoWebShim.ts"),
  "@react-native-async-storage/async-storage": shim("asyncStorage.ts"),
  "expo-secure-store": shim("secureStore.ts"),
  "react-native-tcp-socket": shim("tcpSocket.ts"),
  "react-native-zeroconf": shim("zeroconf.ts"),
  "expo-iap": shim("iap.ts"),
  "react-native-email-link": shim("emailLink.ts"),
  "react-native-webview": shim("webview.tsx"),
  "expo-file-system": shim("fileSystem.ts"),
  "expo-sharing": shim("sharing.ts"),
  "expo-document-picker": shim("documentPicker.ts"),
  "expo-notifications": shim("notifications.ts"),
};

// react-native-web lags React Native on a few APIs the app uses. The app's
// own files get a superset module; packages in node_modules keep resolving
// straight to react-native-web so third-party code is untouched.
// babel-preset-expo rewrites `react-native` imports to the second name
// before Metro resolves them, so both spellings are matched.
const REACT_NATIVE_NAMES = new Set(["react-native", "react-native-web/dist/index"]);
const REACT_NATIVE_WEB_SUPERSET = shim("reactNative.ts");
// The stand-ins themselves are excluded: they import the real
// react-native-web modules they wrap.
const WEB_SHIM_DIR = path.join(__dirname, "src", "platform", "web") + path.sep;
const isAppSource = (file) =>
  !file.includes(`${path.sep}node_modules${path.sep}`) &&
  !file.startsWith(WEB_SHIM_DIR);

// The Expo Babel preset rewrites most `react-native` imports to one file
// each (`react-native-web/dist/exports/Modal`), so those never reach the
// superset. The five below are replaced for the app's own files: an Alert
// that actually shows, a Modal and window size that fit a wide desktop
// window, a back-button stub that stays quiet, and a Share that saves the
// text as a file (there is no share sheet). Each replacement has a
// default export, as the file it stands in for does.
const RNW_EXPORT = /^react-native-web\/dist\/exports\/([A-Za-z]+)(?:\/index(?:\.js)?)?$/;
const REPLACED_RNW_EXPORTS = {
  Alert: shim("alert.ts"),
  BackHandler: shim("backHandler.ts"),
  Modal: shim("wideModal.tsx"),
  Share: shim("share.ts"),
  useWindowDimensions: shim("windowDimensions.ts"),
};

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === "web") {
    if (WEB_SHIMS[moduleName]) {
      return { type: "sourceFile", filePath: WEB_SHIMS[moduleName] };
    }
    if (isAppSource(context.originModulePath)) {
      if (REACT_NATIVE_NAMES.has(moduleName)) {
        return { type: "sourceFile", filePath: REACT_NATIVE_WEB_SUPERSET };
      }
      const replaced = REPLACED_RNW_EXPORTS[RNW_EXPORT.exec(moduleName)?.[1]];
      if (replaced) return { type: "sourceFile", filePath: replaced };
    }
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
