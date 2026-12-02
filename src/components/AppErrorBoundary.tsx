/**
 * BudgetArk - App Error Boundary (crash screen)
 * File: src/components/AppErrorBoundary.tsx
 *
 * Before this, any error thrown while drawing a screen closed the app
 * outright, with no way back. The boundary catches it and shows a crash
 * screen with "Try Again" (re-mounts the crashed tree, so providers reload
 * their data from storage) and "Restart App" (a full JS reload). When the
 * same crash keeps coming back, the retry is hidden and the screen points
 * at a restart (see utils/crashRecovery).
 *
 * What it can't catch, as with any React error boundary: errors in event
 * handlers and async code, and UI freezes (nothing throws when a stuck
 * native window swallows touches - see utils/firstRunHold for that one).
 *
 * App.tsx mounts two: an inner one inside the theme + language providers
 * that renders a themed, translated screen, and a bare outer one for a
 * crash in those providers themselves. The outer one can't call useTheme,
 * so it deliberately reads the default preset's colors straight from
 * themes.ts.
 *
 * The screen shows no error text: a message could carry financial data,
 * and privacy mode / lock-screen rules apply here like anywhere else.
 */

import React from "react";
import { DevSettings, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Updates from "expo-updates";
import { useTranslation } from "react-i18next";
import { t as translate } from "../i18n/translate";
import { useTheme } from "../theme/ThemeProvider";
import { DEFAULT_THEME_ID, THEME_BY_ID, type ThemeColors } from "../theme/themes";
import { isCrashLoop, recordCrash, type CrashHistory } from "../utils/crashRecovery";

type CrashScreenStrings = {
  title: string;
  body: string;
  loopBody: string;
  retry: string;
  restart: string;
};

export type CrashFallbackProps = {
  crashLoop: boolean;
  onRetry: () => void;
  onRestart: () => void;
};

/** Full JS reload. Falls back to an in-place retry where reloading isn't available. */
const restartApp = async (fallback: () => void): Promise<void> => {
  try {
    if (Updates.isEnabled) {
      await Updates.reloadAsync();
      return;
    }
    if (__DEV__) {
      DevSettings.reload();
      return;
    }
  } catch (error) {
    if (__DEV__) console.warn("Crash screen restart failed:", error instanceof Error ? error.name : "unknown");
  }
  fallback();
};

const CrashScreen: React.FC<
  CrashFallbackProps & { colors: ThemeColors; strings: CrashScreenStrings }
> = ({ crashLoop, onRetry, onRestart, colors, strings }) => (
  <View style={[styles.container, { backgroundColor: colors.bg }]} accessibilityRole="alert">
    <Text style={[styles.title, { color: colors.text }]}>{strings.title}</Text>
    <Text style={[styles.body, { color: colors.textDim }]}>
      {crashLoop ? strings.loopBody : strings.body}
    </Text>
    {crashLoop ? null : (
      <TouchableOpacity
        style={[styles.button, { backgroundColor: colors.accent }]}
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={strings.retry}
      >
        <Text style={[styles.buttonText, { color: colors.accentButtonText }]}>{strings.retry}</Text>
      </TouchableOpacity>
    )}
    <TouchableOpacity
      style={[
        styles.button,
        crashLoop
          ? { backgroundColor: colors.accent }
          : { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.cardBorder },
      ]}
      onPress={onRestart}
      accessibilityRole="button"
      accessibilityLabel={strings.restart}
    >
      <Text
        style={[styles.buttonText, { color: crashLoop ? colors.accentButtonText : colors.text }]}
      >
        {strings.restart}
      </Text>
    </TouchableOpacity>
  </View>
);

/** Inner fallback: the user's theme and language. */
export const ThemedCrashFallback: React.FC<CrashFallbackProps> = (props) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <CrashScreen
      {...props}
      colors={colors}
      strings={{
        title: t("common.crashScreen.title"),
        body: t("common.crashScreen.body"),
        loopBody: t("common.crashScreen.loopBody"),
        retry: t("common.crashScreen.retry"),
        restart: t("common.crashScreen.restart"),
      }}
    />
  );
};

/** Outer fallback: no providers to lean on, so the default preset and the bare i18next t. */
export const BareCrashFallback: React.FC<CrashFallbackProps> = (props) => (
  <CrashScreen
    {...props}
    colors={THEME_BY_ID[DEFAULT_THEME_ID].colors}
    strings={{
      title: translate("common.crashScreen.title"),
      body: translate("common.crashScreen.body"),
      loopBody: translate("common.crashScreen.loopBody"),
      retry: translate("common.crashScreen.retry"),
      restart: translate("common.crashScreen.restart"),
    }}
  />
);

type Props = React.PropsWithChildren<{
  Fallback: React.ComponentType<CrashFallbackProps>;
}>;

type State = { crashed: boolean; history: CrashHistory };

export class AppErrorBoundary extends React.Component<Props, State> {
  state: State = { crashed: false, history: [] };

  static getDerivedStateFromError(): Partial<State> {
    return { crashed: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    this.setState((prev) => ({ history: recordCrash(prev.history, Date.now()) }));
    // Never the message: it could carry amounts or names (security rule 14).
    if (__DEV__) {
      console.error(
        "Render crash caught by AppErrorBoundary:",
        error instanceof Error ? error.name : typeof error,
        info.componentStack
      );
    }
  }

  private handleRetry = (): void => {
    this.setState({ crashed: false });
  };

  private handleRestart = (): void => {
    void restartApp(this.handleRetry);
  };

  render(): React.ReactNode {
    const { Fallback, children } = this.props;
    if (!this.state.crashed) return children;
    return (
      <Fallback
        crashLoop={isCrashLoop(this.state.history)}
        onRetry={this.handleRetry}
        onRestart={this.handleRestart}
      />
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 12,
    textAlign: "center",
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
    marginBottom: 24,
  },
  button: {
    minWidth: 200,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 10,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: "600",
  },
});
