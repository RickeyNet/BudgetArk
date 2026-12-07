/**
 * Desktop lock triggers: the inactivity clock, and that nothing is wired
 * up at all on a phone (no desktop bridge).
 */
import {
  DESKTOP_IDLE_LOCK_MS,
  createIdleWatch,
  subscribeToDesktopLock,
} from "../desktopLock";

describe("createIdleWatch", () => {
  let clock = 0;
  const now = (): number => clock;

  beforeEach(() => {
    clock = 1_000_000;
  });

  it("stays quiet until the timeout has fully passed", () => {
    const watch = createIdleWatch(DESKTOP_IDLE_LOCK_MS, now);
    clock += DESKTOP_IDLE_LOCK_MS - 1;
    expect(watch.check()).toBe(false);
    clock += 1;
    expect(watch.check()).toBe(true);
  });

  it("fires once per stretch of inactivity, not on every check", () => {
    const watch = createIdleWatch(1000, now);
    clock += 5000;
    expect(watch.check()).toBe(true);
    clock += 5000;
    expect(watch.check()).toBe(false);
  });

  it("starts over when the user does something", () => {
    const watch = createIdleWatch(1000, now);
    clock += 900;
    watch.touch();
    clock += 900;
    expect(watch.check()).toBe(false);
    clock += 100;
    expect(watch.check()).toBe(true);
    watch.touch();
    clock += 1000;
    expect(watch.check()).toBe(true);
  });

  it("counts time the computer spent asleep", () => {
    const watch = createIdleWatch(DESKTOP_IDLE_LOCK_MS, now);
    clock += 8 * 60 * 60_000;
    expect(watch.check()).toBe(true);
  });
});

describe("subscribeToDesktopLock", () => {
  it("does nothing without the desktop bridge (phones)", () => {
    const onLock = jest.fn();
    const stop = subscribeToDesktopLock(onLock);
    expect(() => stop()).not.toThrow();
    expect(onLock).not.toHaveBeenCalled();
  });
});
