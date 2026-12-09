/**
 * BudgetArk - Lesson Celebration Modal
 * File: src/lessons/LessonCelebrationModal.tsx
 *
 * Confetti + haptic celebration that fires when the user marks a lesson
 * complete. Modeled on DebtPayoffCelebrationModal but scaled down: this
 * fires for an in-flow milestone, not a once-per-debt life event, so the
 * copy and layout stay tighter and the "Next lesson" button keeps the
 * reader moving instead of dumping them back to the Charts tab.
 *
 * Stacks on top of LessonScreen. Two open modals work fine on iOS and
 * Android; we just dismiss in the correct order (celebration first, then
 * optionally the underlying LessonScreen via the Next handler).
 */

import React, { useEffect, useMemo } from "react";
import {
  Animated,
  Easing,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useAnimatedValue,
} from "react-native";
import ConfirmHost from "../components/ConfirmHost";
import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import type { ThemeColors } from "../theme/themes";
import type { Chapter, LessonStub } from "../types";
import { triggerHaptic } from "../utils/haptics";
import ConfettiBurst from "../components/ConfettiBurst";

interface LessonCelebrationModalProps {
  visible: boolean;
  /** Lesson the user just completed. */
  stub: LessonStub | null;
  /** Resolved chapter for that lesson, for progress copy. */
  chapter: Chapter | null;
  /** Total authored lessons across the whole curriculum. */
  totalAuthored: number;
  /** Authored lessons already complete (post-write, includes this one). */
  totalCompleted: number;
  /** Completed lessons inside the current chapter (post-write). */
  chapterCompleted: number;
  /** Total authored lessons inside the current chapter. */
  chapterTotal: number;
  /** True when this was the user's first ever completed lesson. */
  isFirstEver: boolean;
  /** True when this completion finished the chapter. */
  isChapterComplete: boolean;
  /** True when this completion finished the entire authored curriculum. */
  isCourseComplete: boolean;
  /** Stub for the next lesson, if one exists in the curriculum. */
  nextStub: LessonStub | null;
  onClose: () => void;
  /** Called when the user taps "Next lesson". Receives the next stub. */
  onNext: (stub: LessonStub) => void;
}

const LessonCelebrationModal: React.FC<LessonCelebrationModalProps> = ({
  visible,
  stub,
  chapter,
  totalAuthored,
  totalCompleted,
  chapterCompleted,
  chapterTotal,
  isFirstEver,
  isChapterComplete,
  isCourseComplete,
  nextStub,
  onClose,
  onNext,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // useAnimatedValue instead of useRef(new Animated.Value()).current so no
  // ref is read during render (react-hooks/refs).
  const pulse = useAnimatedValue(0);

  useEffect(() => {
    if (!visible) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }

    triggerHaptic("success");

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );

    pulseLoop.start();

    return () => {
      pulseLoop.stop();
    };
  }, [pulse, visible]);

  if (!stub || !chapter) return null;

  const glyphScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.08],
  });

  const kicker: string = isCourseComplete
    ? t("charts.lessons.celebration.kicker.course")
    : isChapterComplete
      ? t("charts.lessons.celebration.kicker.chapter", { number: chapter.number })
      : isFirstEver
        ? t("charts.lessons.celebration.kicker.first")
        : t("charts.lessons.celebration.kicker.lesson");

  const title: string = isCourseComplete
    ? t("charts.lessons.celebration.title.course")
    : isChapterComplete
      ? t("charts.lessons.celebration.title.chapter", { chapter: chapter.title })
      : stub.title;

  const subtitle: string = isCourseComplete
    ? t("charts.lessons.celebration.subtitle.course", {
        completed: totalCompleted,
        total: totalAuthored,
      })
    : isChapterComplete
      ? t("charts.lessons.celebration.subtitle.chapter", {
          number: chapter.number,
          completed: totalCompleted,
          total: totalAuthored,
        })
      : isFirstEver
        ? t("charts.lessons.celebration.subtitle.first")
        : t("charts.lessons.celebration.subtitle.lesson", {
            number: chapter.number,
            completed: chapterCompleted,
            total: chapterTotal,
          });

  const heroGlyph = isCourseComplete ? "🏴‍☠️" : isChapterComplete ? chapter.glyph : "✨";

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={styles.screen}>
        <ConfettiBurst active={visible} />

        <View style={styles.content}>
          <Animated.Text
            style={[styles.heroGlyph, { transform: [{ scale: glyphScale }] }]}
          >
            {heroGlyph}
          </Animated.Text>
          <Text style={styles.kicker}>{kicker}</Text>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          {/* Course progress mini-bar */}
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width:
                    totalAuthored > 0
                      ? `${Math.round((totalCompleted / totalAuthored) * 100)}%`
                      : "0%",
                },
              ]}
            />
          </View>
          <Text style={styles.progressLabel}>
            {t("charts.lessons.celebration.progress", {
              completed: totalCompleted,
              total: totalAuthored,
            })}
          </Text>

          <View style={styles.actions}>
            {nextStub ? (
              <TouchableOpacity
                style={styles.primaryButton}
                onPress={() => onNext(nextStub)}
                activeOpacity={0.85}
              >
                <Text style={styles.primaryButtonText}>{t("charts.lessons.celebration.nextLesson")}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[
                nextStub ? styles.secondaryButton : styles.primaryButton,
                nextStub ? null : { backgroundColor: colors.accent },
              ]}
              onPress={onClose}
              activeOpacity={0.85}
            >
              <Text
                style={
                  nextStub ? styles.secondaryButtonText : styles.primaryButtonText
                }
              >
                {nextStub ? t("common.done") : t("common.close")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
      <ConfirmHost />
    </Modal>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.bg,
      justifyContent: "center",
      paddingHorizontal: 24,
    },
    content: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 28,
      paddingHorizontal: 24,
      paddingVertical: 32,
      alignItems: "center",
    },
    heroGlyph: {
      fontSize: 56,
      marginBottom: 10,
    },
    kicker: {
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 1.4,
      color: colors.success,
      marginBottom: 8,
      textAlign: "center",
    },
    title: {
      fontSize: 22,
      lineHeight: 28,
      fontWeight: "800",
      color: colors.text,
      textAlign: "center",
      marginBottom: 8,
    },
    subtitle: {
      fontSize: 14,
      lineHeight: 20,
      color: colors.textDim,
      textAlign: "center",
      marginBottom: 20,
    },
    progressTrack: {
      width: "100%",
      height: 6,
      backgroundColor: `${colors.accent}20`,
      borderRadius: 999,
      overflow: "hidden",
      marginBottom: 6,
    },
    progressFill: {
      height: "100%",
      backgroundColor: colors.accent,
      borderRadius: 999,
      minWidth: 2,
    },
    progressLabel: {
      fontSize: 12,
      color: colors.textMuted,
      marginBottom: 22,
      fontVariant: ["tabular-nums"],
    },
    actions: {
      width: "100%",
      gap: 10,
    },
    secondaryButton: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: "center",
    },
    secondaryButtonText: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.text,
    },
    primaryButton: {
      backgroundColor: colors.accent,
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: "center",
    },
    primaryButtonText: {
      fontSize: 15,
      fontWeight: "800",
      color: colors.accentButtonText,
    },
  });

export default LessonCelebrationModal;
