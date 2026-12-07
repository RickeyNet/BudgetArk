/**
 * Desktop share: `Share.share({ message })` becomes one Save As request
 * carrying the text as a .txt file, and never falls back to anything else
 * when there is no desktop shell.
 */
import { Share, shareText } from "../share";

type Global = { budgetarkDesktop?: unknown };

const installBridge = (save: jest.Mock): void => {
  (globalThis as Global).budgetarkDesktop = { bridgeVersion: 1, files: { save } };
};

afterEach(() => {
  delete (globalThis as Global).budgetarkDesktop;
});

describe("shareText", () => {
  it("joins message and url, skipping what is missing", () => {
    expect(shareText({ message: "Totals" })).toBe("Totals");
    expect(shareText({ message: "Totals", url: "https://budgetark.app" })).toBe(
      "Totals\nhttps://budgetark.app"
    );
    expect(shareText({ title: "Only a title" })).toBe("");
  });
});

describe("Share.share", () => {
  it("offers the text as a UTF-8 .txt file through Save As", async () => {
    const save = jest.fn().mockResolvedValue({ saved: true });
    installBridge(save);
    const result = await Share.share({ message: "Sparquote: 12 % - 1 000 €" });
    expect(result).toEqual({ action: "sharedAction" });
    expect(save).toHaveBeenCalledTimes(1);
    const request = save.mock.calls[0][0];
    expect(request.suggestedName).toBe("budgetark-summary.txt");
    expect(Buffer.from(request.base64, "base64").toString("utf8")).toBe(
      "Sparquote: 12 % - 1 000 €\n"
    );
  });

  it("reports a cancelled dialog as dismissed", async () => {
    installBridge(jest.fn().mockResolvedValue({ saved: false }));
    await expect(Share.share({ message: "x" })).resolves.toEqual({
      action: "dismissedAction",
    });
  });

  it("rejects with nothing to save, without opening a dialog", async () => {
    const save = jest.fn();
    installBridge(save);
    await expect(Share.share({})).rejects.toThrow();
    expect(save).not.toHaveBeenCalled();
  });

  it("rejects outside the desktop shell", async () => {
    await expect(Share.share({ message: "x" })).rejects.toThrow();
  });
});
