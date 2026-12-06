/**
 * Runs the existing golden-fixture suites a second time with
 * `react-native-quick-crypto` replaced by the desktop stand-in.
 *
 * The fixtures in those suites were produced by old app versions and pin
 * the storage (V1/V2/V3) and crypto-js compatibility contracts. Requiring
 * the suites from here re-registers every one of their tests against the
 * desktop crypto, with no copied fixtures to drift: if desktop could not
 * read a phone's data, this file fails.
 */
jest.mock("react-native-quick-crypto", () => ({
  __esModule: true,
  default: require("../quickCryptoWebShim").default,
}));

describe("desktop crypto: nativeCrypto compatibility suite", () => {
  require("../../../crypto/__tests__/nativeCrypto.test");
});

describe("desktop crypto: encryptedStorage golden fixtures", () => {
  require("../../../storage/__tests__/encryptedStorage.test");
});

it("the suites above ran on the stand-in, not node crypto", () => {
  const mapped = require("react-native-quick-crypto").default;
  expect(mapped).toBe(require("../quickCryptoWebShim").default);
});
