/**
 * Debt type helpers. A personal loan is stored as personal_credit +
 * creditKind "loan" so older peers keep it intact; these pin the mapping
 * both ways, that an unknown creditKind from a newer app reads as a card
 * and survives an untouched save, and that a type change clears a stale
 * "loan".
 */
import { makeDebt } from "../../__tests__/fixtures";
import {
  debtFieldsForType,
  debtTypeOf,
  isCreditCardDebt,
  isLoanDebt,
  isPersonalLoanDebt,
} from "../debtType";

describe("debt type predicates", () => {
  it("reads a legacy Credit / Personal debt (no creditKind) as a card", () => {
    const debt = makeDebt({ debtClass: "personal_credit" });
    expect(isCreditCardDebt(debt)).toBe(true);
    expect(isPersonalLoanDebt(debt)).toBe(false);
    expect(isLoanDebt(debt)).toBe(false);
    expect(debtTypeOf(debt)).toBe("personal_credit");
  });

  it("reads creditKind loan as a personal loan", () => {
    const debt = makeDebt({ debtClass: "personal_credit", creditKind: "loan" });
    expect(isPersonalLoanDebt(debt)).toBe(true);
    expect(isCreditCardDebt(debt)).toBe(false);
    expect(isLoanDebt(debt)).toBe(true);
    expect(debtTypeOf(debt)).toBe("personal_loan");
  });

  it("reads an explicit card and an unknown future kind as a card", () => {
    expect(isCreditCardDebt(makeDebt({ creditKind: "card" }))).toBe(true);
    expect(isCreditCardDebt(makeDebt({ creditKind: "line_of_credit" }))).toBe(true);
    expect(debtTypeOf(makeDebt({ creditKind: "line_of_credit" }))).toBe(
      "personal_credit"
    );
  });

  it("treats car and house as loans and ignores a stale creditKind on them", () => {
    for (const debtClass of ["car", "house"] as const) {
      const debt = makeDebt({ debtClass, creditKind: "loan" });
      expect(isLoanDebt(debt)).toBe(true);
      expect(isCreditCardDebt(debt)).toBe(false);
      expect(isPersonalLoanDebt(debt)).toBe(false);
      expect(debtTypeOf(debt)).toBe(debtClass);
    }
  });
});

describe("debtFieldsForType", () => {
  it("maps each picked type to its stored fields", () => {
    expect(debtFieldsForType("personal_credit")).toEqual({
      debtClass: "personal_credit",
      creditKind: undefined,
    });
    expect(debtFieldsForType("personal_loan")).toEqual({
      debtClass: "personal_credit",
      creditKind: "loan",
    });
    expect(debtFieldsForType("car")).toEqual({ debtClass: "car", creditKind: undefined });
    expect(debtFieldsForType("house")).toEqual({ debtClass: "house", creditKind: undefined });
  });

  it("keeps an unknown creditKind when the type is left alone", () => {
    const current = makeDebt({ creditKind: "line_of_credit" });
    expect(debtFieldsForType("personal_credit", current)).toEqual({
      debtClass: "personal_credit",
      creditKind: "line_of_credit",
    });
  });

  it("clears creditKind explicitly when a personal loan becomes another type", () => {
    const current = makeDebt({ creditKind: "loan" });
    const fields = debtFieldsForType("car", current);
    expect(fields).toEqual({ debtClass: "car", creditKind: undefined });
    // The key is present, so an update spread overwrites the stored "loan".
    expect("creditKind" in fields).toBe(true);
    expect({ ...current, ...debtFieldsForType("personal_credit", current) }.creditKind).toBe(
      undefined
    );
  });
});
