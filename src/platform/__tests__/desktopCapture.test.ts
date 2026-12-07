/**
 * Desktop privacy mode: a guard exists only where the OS blocks capture.
 */
import {
  desktopCanBlockCapture,
  getDesktopCaptureGuard,
} from "../desktopCapture";

type Global = { budgetarkDesktop?: unknown };

const install = (supported: boolean, setCaptureBlocked: jest.Mock): void => {
  (globalThis as Global).budgetarkDesktop = {
    bridgeVersion: 1,
    window: { captureBlockingSupported: supported, setCaptureBlocked },
  };
};

afterEach(() => {
  delete (globalThis as Global).budgetarkDesktop;
});

it("has no guard on phones (no desktop bridge)", () => {
  expect(desktopCanBlockCapture()).toBe(false);
  expect(getDesktopCaptureGuard()).toBeNull();
});

it("has no guard where the OS cannot block capture (Linux)", () => {
  const setCaptureBlocked = jest.fn().mockResolvedValue(false);
  install(false, setCaptureBlocked);
  expect(desktopCanBlockCapture()).toBe(false);
  expect(getDesktopCaptureGuard()).toBeNull();
  expect(setCaptureBlocked).not.toHaveBeenCalled();
});

it("turns blocking on and off where it is supported (Windows)", () => {
  const setCaptureBlocked = jest.fn().mockResolvedValue(true);
  install(true, setCaptureBlocked);
  expect(desktopCanBlockCapture()).toBe(true);
  const guard = getDesktopCaptureGuard();
  guard?.enable();
  guard?.disable();
  expect(setCaptureBlocked.mock.calls).toEqual([[true], [false]]);
});

it("swallows a refused request instead of throwing into the UI", async () => {
  install(true, jest.fn().mockRejectedValue(new Error("refused")));
  expect(() => getDesktopCaptureGuard()?.enable()).not.toThrow();
  await new Promise((resolve) => setImmediate(resolve));
});
