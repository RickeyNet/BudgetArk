import {
  CRASH_LOOP_THRESHOLD,
  CRASH_LOOP_WINDOW_MS,
  isCrashLoop,
  recordCrash,
} from "../crashRecovery";

const T0 = Date.parse("2026-12-01T12:00:00.000Z");

describe("recordCrash / isCrashLoop", () => {
  it("a single crash is not a loop", () => {
    const history = recordCrash([], T0);
    expect(history).toEqual([T0]);
    expect(isCrashLoop(history)).toBe(false);
  });

  it("repeated crashes inside the window become a loop", () => {
    let history = recordCrash([], T0);
    for (let i = 1; i < CRASH_LOOP_THRESHOLD; i++) {
      history = recordCrash(history, T0 + i * 1000);
    }
    expect(isCrashLoop(history)).toBe(true);
  });

  it("crashes older than the window are forgotten", () => {
    let history = recordCrash([], T0);
    history = recordCrash(history, T0 + 1000);
    history = recordCrash(history, T0 + CRASH_LOOP_WINDOW_MS + 5000);
    expect(history).toEqual([T0 + CRASH_LOOP_WINDOW_MS + 5000]);
    expect(isCrashLoop(history)).toBe(false);
  });

  it("ignores timestamps from the future (clock moved back)", () => {
    const history = recordCrash([T0 + 60_000], T0);
    expect(history).toEqual([T0]);
  });
});
