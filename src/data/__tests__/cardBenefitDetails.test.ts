/**
 * BudgetArk - Card Benefit Details tests
 *
 * The fine-print lines are keyed by product and benefit id as plain
 * strings, so a renamed or removed benefit would silently orphan its
 * details. These checks keep every key pointing at a real benefit.
 */

import { BENEFIT_DETAIL_KEYS, benefitDetailsFor } from "../cardBenefitDetails";
import { findCardProduct } from "../cardBenefitsCatalog";

describe("card benefit details", () => {
  it("only describes benefits that exist in the catalog", () => {
    expect(BENEFIT_DETAIL_KEYS.length).toBeGreaterThan(0);
    for (const key of BENEFIT_DETAIL_KEYS) {
      const [productId, benefitId, ...rest] = key.split("/");
      expect(rest).toEqual([]);
      const product = findCardProduct(productId);
      expect(product).toBeDefined();
      expect(product?.benefits.some((b) => b.id === benefitId)).toBe(true);
    }
  });

  it("has only non-empty lines that end as sentences, with no repeats", () => {
    for (const key of BENEFIT_DETAIL_KEYS) {
      const [productId, benefitId] = key.split("/");
      const lines = benefitDetailsFor(productId, benefitId);
      expect(lines.length).toBeGreaterThan(0);
      expect(new Set(lines).size).toBe(lines.length);
      for (const line of lines) {
        expect(line.trim()).toBe(line);
        expect(line.endsWith(".")).toBe(true);
      }
    }
  });

  it("does not repeat the catalog's own note", () => {
    for (const key of BENEFIT_DETAIL_KEYS) {
      const [productId, benefitId] = key.split("/");
      const note = findCardProduct(productId)?.benefits.find(
        (b) => b.id === benefitId
      )?.note;
      if (note) expect(benefitDetailsFor(productId, benefitId)).not.toContain(note);
    }
  });

  it("returns nothing for a custom card or an unknown benefit", () => {
    expect(benefitDetailsFor("custom:abc", "travel")).toEqual([]);
    expect(benefitDetailsFor("amex-platinum", "nope")).toEqual([]);
  });
});
