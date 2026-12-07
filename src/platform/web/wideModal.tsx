/**
 * BudgetArk - Modal for wide windows (desktop / web)
 * File: src/platform/web/wideModal.tsx
 *
 * Every sheet and dialog in the app is a full-width React Native Modal,
 * laid out for a phone. Across a desktop window that means a form 1300px
 * wide. On desktop the app's `Modal` imports resolve to this wrapper (see
 * metro.config.js), so all ~50 modals get the desktop treatment without
 * being edited: in a wide window their
 * content is laid out in a centred column of sheet width, and the strips
 * either side are filled with the modal's own backdrop colour so the
 * dimmed background still spans the window.
 *
 * The backdrop colour is read from the rendered modal rather than passed
 * in, because each modal paints its own overlay from the theme.
 *
 * The element tree is the same in a narrow window (only the styles
 * change), so dragging the window across the breakpoint never remounts an
 * open form and loses what was typed.
 *
 * A modal that must keep the whole window (the coachmark spotlight points
 * at things anywhere on screen) opts out with
 * `nativeID={FULL_WINDOW_MODAL_ID}`.
 */

import React, { useLayoutEffect, useMemo, useRef } from "react";
import type { ModalProps } from "react-native";
// The package root, not "react-native": that name resolves to reactNative.ts.
import {
  Modal as BaseModal,
  StyleSheet,
  View,
  useWindowDimensions as useRealWindowDimensions,
} from "react-native-web";
import { DrawingAreaContext } from "../../theme/drawingArea";
import "./desktopChrome";
import { FULL_WINDOW_MODAL_ID, resolveWideLayout } from "../../theme/wideLayout";

/** Used when the modal paints no backdrop of its own. */
const FALLBACK_SCRIM = "rgba(0, 0, 0, 0.6)";
/** How far down the modal's own tree to look for its backdrop. */
const BACKDROP_SEARCH_DEPTH = 4;

const isPainted = (color: string): boolean =>
  color !== "" && color !== "transparent" && !/,\s*0\)$/.test(color);

/**
 * The background colour of the modal's outermost painted layer: its
 * overlay for a transparent modal, its page for an opaque one.
 */
const readBackdropColor = (column: Element): string | null => {
  let node: Element | null = column.firstElementChild;
  for (let depth = 0; node && depth < BACKDROP_SEARCH_DEPTH; depth += 1) {
    const color = getComputedStyle(node).backgroundColor;
    if (isPainted(color)) return color;
    node = node.firstElementChild;
  }
  return null;
};

export const Modal: React.FC<ModalProps> = (props) => {
  const { children, ...rest } = props;
  const real = useRealWindowDimensions() as { width: number; height: number };
  const layout = resolveWideLayout(true, real.width);
  const columned = layout.wide && props.nativeID !== FULL_WINDOW_MODAL_ID;
  const fallbackScrim = props.transparent ? FALLBACK_SCRIM : "";

  const leftRef = useRef<HTMLElement | null>(null);
  const rightRef = useRef<HTMLElement | null>(null);
  const columnRef = useRef<HTMLElement | null>(null);

  // Paints the strips either side of the column in the modal's own
  // backdrop colour. Only the strips: the backdrop is usually translucent,
  // and painting it behind the column as well would dim that part twice.
  // Done on the elements directly, not through React state: the colour
  // belongs to the modal's content, which re-renders (and can first
  // appear, or change theme) without this wrapper rendering at all - hence
  // the observer. Runs before paint, so the strips never flash unpainted.
  useLayoutEffect(() => {
    const left = leftRef.current;
    const right = rightRef.current;
    const column = columnRef.current;
    if (!left || !right || !column || !columned) return;
    const paint = (): void => {
      const color = readBackdropColor(column) ?? fallbackScrim;
      left.style.backgroundColor = color;
      right.style.backgroundColor = color;
    };
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(column, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style"],
    });
    return () => observer.disconnect();
  }, [columned, fallbackScrim, props.visible]);

  // null = the whole window (also undoes a screen column's size above us).
  const area = useMemo(
    () =>
      columned ? { width: layout.sheetWidth, height: real.height } : null,
    [columned, layout.sheetWidth, real.height]
  );

  return (
    <BaseModal {...rest}>
      <DrawingAreaContext.Provider value={area}>
        <View style={styles.row}>
          <View ref={leftRef} style={columned ? styles.fill : styles.gone} />
          <View
            ref={columnRef}
            style={columned ? { width: layout.sheetWidth } : styles.fill}
          >
            {children}
          </View>
          <View ref={rightRef} style={columned ? styles.fill : styles.gone} />
        </View>
      </DrawingAreaContext.Provider>
    </BaseModal>
  );
};

export default Modal;

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: "row",
  },
  fill: {
    flex: 1,
  },
  gone: {
    display: "none",
  },
});
