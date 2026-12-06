/**
 * BudgetArk - Card Benefits Catalog shape tests
 *
 * The catalog is hand-edited whenever an issuer changes its terms. These
 * checks catch the edits that would silently break tracking: a duplicate
 * or renamed id, an uppercase pattern (matching is against lowercased
 * text), or a statement-credit benefit with nothing to match on.
 */

import {
  CARD_BENEFITS_CATALOG_AS_OF,
  CARD_PRODUCTS,
  findCardProduct,
} from "../cardBenefitsCatalog";

const allPatterns = (lists: (readonly string[] | undefined)[]): string[] =>
  lists.flatMap((list) => list ?? []);

describe("card benefits catalog", () => {
  it("is stamped with the month it was checked", () => {
    expect(CARD_BENEFITS_CATALOG_AS_OF).toMatch(/^\d{4}-\d{2}$/);
  });

  it("has unique product ids and unique benefit ids per product", () => {
    const productIds = CARD_PRODUCTS.map((p) => p.id);
    expect(new Set(productIds).size).toBe(productIds.length);
    for (const product of CARD_PRODUCTS) {
      const ids = product.benefits.map((b) => b.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(findCardProduct(product.id)).toBe(product);
    }
  });

  it("keeps every pattern lowercase and non-empty", () => {
    for (const product of CARD_PRODUCTS) {
      const patterns = allPatterns([
        product.namePatterns,
        product.nameExcludes,
        ...product.benefits.flatMap((b) => [b.creditPatterns, b.merchantPatterns]),
      ]);
      for (const pattern of patterns) {
        expect(pattern.trim().length).toBeGreaterThan(0);
        expect(pattern).toBe(pattern.toLowerCase());
      }
      expect(product.namePatterns.length).toBeGreaterThan(0);
    }
  });

  it("gives every statement credit something to match, and sane amounts", () => {
    for (const product of CARD_PRODUCTS) {
      expect(product.annualFee).toBeGreaterThanOrEqual(0);
      for (const benefit of product.benefits) {
        expect(benefit.amount).toBeGreaterThanOrEqual(0);
        if (benefit.tracking === "statementCredit") {
          expect(benefit.amount).toBeGreaterThan(0);
          expect(benefit.creditPatterns?.length ?? 0).toBeGreaterThan(0);
        }
      }
    }
  });
});
