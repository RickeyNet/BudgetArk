/**
 * Keyboard PIN entry: which key presses reach the PIN pad.
 */
import { pinKeyFor, subscribeToPinKeys } from "../pinKeyboard";

describe("pinKeyFor", () => {
  it("accepts every digit, from the number row or the keypad", () => {
    for (const digit of "0123456789") {
      expect(pinKeyFor({ key: digit })).toEqual({ kind: "digit", digit });
    }
  });

  it("maps Backspace and Enter", () => {
    expect(pinKeyFor({ key: "Backspace" })).toEqual({ kind: "backspace" });
    expect(pinKeyFor({ key: "Enter" })).toEqual({ kind: "submit" });
  });

  it("ignores everything else", () => {
    for (const key of ["a", "Z", " ", "Tab", "Escape", "Delete", "ArrowLeft", "12", "", "٣", "F5"]) {
      expect(pinKeyFor({ key })).toBeNull();
    }
  });

  it("ignores shortcuts, so Ctrl+1 or Alt+2 is not a digit", () => {
    expect(pinKeyFor({ key: "1", ctrlKey: true })).toBeNull();
    expect(pinKeyFor({ key: "2", altKey: true })).toBeNull();
    expect(pinKeyFor({ key: "3", metaKey: true })).toBeNull();
  });

  it("ignores a held-down key and input-method composition", () => {
    expect(pinKeyFor({ key: "7", repeat: true })).toBeNull();
    expect(pinKeyFor({ key: "Enter", repeat: true })).toBeNull();
    expect(pinKeyFor({ key: "7", isComposing: true })).toBeNull();
  });
});

describe("subscribeToPinKeys", () => {
  it("does nothing without the desktop bridge (phones)", () => {
    const onKey = jest.fn();
    const stop = subscribeToPinKeys(onKey);
    expect(() => stop()).not.toThrow();
    expect(onKey).not.toHaveBeenCalled();
  });
});
