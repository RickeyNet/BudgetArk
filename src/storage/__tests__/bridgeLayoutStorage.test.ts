/** Bridge -> Customize: hidden cards persist, and anything unreadable shows them. */

import { getHiddenBridgeCards, setBridgeCardHidden } from "../bridgeLayoutStorage";

let mockStore: Map<string, string>;

jest.mock("../encryptedStorage", () => ({
  getItem: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItem: jest.fn(async (k: string, v: string) => {
    mockStore.set(k, v);
  }),
}));

const KEY = "@budgetark_bridge_hidden_cards";

beforeEach(() => {
  mockStore = new Map();
});

describe("bridgeLayoutStorage", () => {
  it("shows every card by default", async () => {
    expect(await getHiddenBridgeCards()).toEqual([]);
  });

  it("hides a card and brings it back", async () => {
    expect(await setBridgeCardHidden("thisMonth", true)).toEqual(["thisMonth"]);
    expect(await getHiddenBridgeCards()).toEqual(["thisMonth"]);
    expect(await setBridgeCardHidden("thisMonth", false)).toEqual([]);
    expect(await getHiddenBridgeCards()).toEqual([]);
  });

  it.each(["not json", "{}", '"thisMonth"', '["netWorth", 3]'])(
    "shows every card when the stored value is %s",
    async (raw) => {
      mockStore.set(KEY, raw);
      expect(await getHiddenBridgeCards()).toEqual([]);
    }
  );
});
