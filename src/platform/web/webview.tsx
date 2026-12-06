/**
 * BudgetArk - WebView stand-in (desktop / web)
 * File: src/platform/web/webview.tsx
 *
 * `react-native-webview` has no web implementation. Its one use is the
 * Teller Connect bank-login sheet, which is an open question in the desktop
 * plan (it needs a separately sandboxed window owned by the main process,
 * not an element inside the app's own page). Until that exists this renders
 * nothing, so the sheet opens empty rather than crashing the bundle.
 */

import React from "react";
import { View, type ViewProps } from "react-native";

export type WebViewMessageEvent = {
  nativeEvent: { data: string };
};

// Only `style` is read; the real component's other props are accepted by
// the caller's types (it compiles against react-native-webview) and ignored.
type WebViewProps = Pick<ViewProps, "style">;

export const WebView = React.forwardRef<View, WebViewProps>(
  function WebView({ style }, ref) {
    return <View ref={ref} style={style} />;
  }
);

export default WebView;
