/**
 * Desktop alerts: an `Alert.alert` call becomes one message-box request,
 * the reply runs exactly one handler, and a box that could not be shown
 * runs none.
 */
import { Alert, planAlert, resolveAlertReply } from "../alert";
import {
  MAX_MESSAGE_BODY_LENGTH,
  MAX_MESSAGE_BUTTONS,
  MAX_MESSAGE_TITLE_LENGTH,
  parseMessageRequest,
} from "../../desktopWindowPolicy";

type Global = { budgetarkDesktop?: unknown };

const installBridge = (showMessage: jest.Mock): void => {
  (globalThis as Global).budgetarkDesktop = {
    bridgeVersion: 1,
    window: { showMessage },
  };
};

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

afterEach(() => {
  delete (globalThis as Global).budgetarkDesktop;
});

describe("planAlert", () => {
  it("maps a confirmation to labels and the cancel button's index", () => {
    const plan = planAlert("Delete?", "Gone for good.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive" },
    ]);
    expect(plan.request).toEqual({
      title: "Delete?",
      message: "Gone for good.",
      buttons: ["Cancel", "Delete"],
      cancelIndex: 0,
    });
  });

  it("gives a title-only alert a single OK button and no cancel", () => {
    expect(planAlert("Saved").request).toEqual({
      title: "Saved",
      message: "",
      buttons: ["OK"],
      cancelIndex: -1,
    });
    expect(planAlert("Saved", undefined, []).request.buttons).toEqual(["OK"]);
  });

  it("labels a button that has no text", () => {
    expect(planAlert("x", "y", [{}]).request.buttons).toEqual(["OK"]);
  });

  it("always produces a request the main process accepts", () => {
    const huge = planAlert(
      "t".repeat(MAX_MESSAGE_TITLE_LENGTH * 2),
      "m".repeat(MAX_MESSAGE_BODY_LENGTH * 2),
      Array.from({ length: MAX_MESSAGE_BUTTONS + 3 }, (_, i) => ({
        text: `button ${i} `.repeat(40),
      }))
    );
    expect(parseMessageRequest(huge.request)).not.toBeNull();
    expect(huge.buttons).toHaveLength(MAX_MESSAGE_BUTTONS);
    expect(
      parseMessageRequest(planAlert(undefined, null, null).request)
    ).not.toBeNull();
  });
});

describe("resolveAlertReply", () => {
  const buttons = [{ text: "Cancel" }, { text: "Delete" }];

  it("returns the pressed button", () => {
    expect(resolveAlertReply(buttons, 1)).toBe(buttons[1]);
  });

  it("treats anything else as dismissed", () => {
    for (const reply of [2, -1, 0.5, "1", null, undefined, Number.NaN]) {
      expect(resolveAlertReply(buttons, reply)).toBeNull();
    }
  });
});

describe("Alert.alert on desktop", () => {
  it("runs only the handler of the button that was pressed", async () => {
    const showMessage = jest.fn().mockResolvedValue(1);
    installBridge(showMessage);
    const onCancel = jest.fn();
    const onDelete = jest.fn();
    const onDismiss = jest.fn();
    Alert.alert(
      "Delete?",
      "Gone for good.",
      [
        { text: "Cancel", style: "cancel", onPress: onCancel },
        { text: "Delete", style: "destructive", onPress: onDelete },
      ],
      { onDismiss }
    );
    await flush();
    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("runs no button handler when the box is closed without a choice", async () => {
    installBridge(jest.fn().mockResolvedValue(2));
    const onYes = jest.fn();
    const onDismiss = jest.fn();
    Alert.alert("Sure?", "", [{ text: "Yes", onPress: onYes }, { text: "Also yes", onPress: onYes }], {
      onDismiss,
    });
    await flush();
    expect(onYes).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("runs no button handler when the box cannot be shown", async () => {
    installBridge(jest.fn().mockRejectedValue(new Error("refused")));
    const onDelete = jest.fn();
    const onDismiss = jest.fn();
    Alert.alert("Delete?", "", [{ text: "Delete", onPress: onDelete }], { onDismiss });
    await flush();
    expect(onDelete).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
