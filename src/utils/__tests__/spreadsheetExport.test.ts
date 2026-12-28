/**
 * Spreadsheet export tests (exportSpreadsheet) for .xlsx and .csv.
 *
 * The real SheetJS workbook build runs; we capture the bytes the exporter
 * would have written to disk and parse them back to assert structure. Mocked
 * edges: expo-file-system (capture writes), react-native Platform, the native
 * share call, the storage getters, and the backup-reminder stamp.
 */

import * as XLSX from "xlsx";

const mockWritten = { content: "", encoding: "", created: false };

jest.mock("expo-file-system", () => ({
  Paths: { document: "doc", cache: "cache" },
  File: class {
    uri: string;
    constructor(dir: string, name: string) {
      this.uri = `${dir}/${name}`;
    }
    create() {
      mockWritten.created = true;
    }
    write(content: string, opts: { encoding: string }) {
      mockWritten.content = content;
      mockWritten.encoding = opts?.encoding;
    }
  },
}));
jest.mock("react-native", () => ({ Platform: { OS: "android" } }));

const mockShareLocalFile = jest.fn(async () => {});
jest.mock("../iosNativeShare", () => ({
  shareLocalFile: mockShareLocalFile,
  waitForIosModalTeardown: jest.fn(async () => {}),
}));

const debtFixture = {
  id: "d1",
  name: "Car Loan",
  balance: 5000,
  originalBalance: 10000,
  rate: 6.5,
  minPayment: 200,
  owner: "mine",
  debtClass: "car",
  debtClassSource: "manual",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};
const entryFixtures = [
  {
    id: "e1",
    type: "income",
    category: "Salary",
    amount: 4000,
    date: "2026-06-01",
    createdAt: "2026-06-01T00:00:00.000Z",
  },
  {
    id: "e2",
    type: "expense",
    category: "Food",
    amount: 30,
    date: "2026-06-02",
    createdAt: "2026-06-02T00:00:00.000Z",
  },
];

const mockGetDebts = jest.fn(async () => [debtFixture]);
jest.mock("../../storage/debtStorage", () => ({
  getDebts: mockGetDebts,
  getPayments: jest.fn(async () => []),
}));
jest.mock("../../storage/budgetStorage", () => ({
  getBudgetEntries: jest.fn(async () => entryFixturesRef),
  getCategoryBudgetLimits: jest.fn(async () => []),
}));
jest.mock("../../storage/savingsGoalStorage", () => ({
  getSavingsGoals: jest.fn(async () => []),
}));
jest.mock("../../storage/assetAccountStorage", () => ({
  getAssetAccounts: jest.fn(async () => []),
}));
jest.mock("../../storage/holdingsStorage", () => ({
  getHoldings: jest.fn(async () => []),
}));
jest.mock("../../storage/userStorage", () => ({ getOrCreateUser: jest.fn(async () => null) }));
jest.mock("../../storage/debtMilestoneStorage", () => ({
  getDebtMilestonePlan: jest.fn(async () => null),
}));
jest.mock("../../storage/businessStorage", () => ({
  getBusinesses: jest.fn(async () => []),
}));
jest.mock("../../storage/personStorage", () => ({
  getPeople: jest.fn(async () => []),
}));
const mockRecordBackup = jest.fn(async () => {});
jest.mock("../../storage/backupReminderStorage", () => ({
  recordBackup: mockRecordBackup,
}));

const entryFixturesRef = entryFixtures;

// eslint-disable-next-line import/first -- must require after the jest.mock factories' captured consts initialize (ts-jest emits CJS, so import position is require order)
import { exportSpreadsheet } from "../spreadsheetExport";

// The exporter logs progress via console.info; keep test output clean.
jest.spyOn(console, "info").mockImplementation(() => {});

beforeEach(() => {
  mockWritten.content = "";
  mockWritten.encoding = "";
  mockWritten.created = false;
  mockShareLocalFile.mockClear();
  mockRecordBackup.mockClear();
  mockGetDebts.mockClear();
  mockGetDebts.mockImplementation(async () => [debtFixture]);
});

describe("exportSpreadsheet - CSV", () => {
  it("writes a budget-entries CSV and shares it", async () => {
    const result = await exportSpreadsheet("csv");

    expect(result).toMatchObject({ format: "csv", entryCount: 2, partial: false });
    expect(result.missingSections).toEqual([]);
    expect(mockWritten.encoding).toBe("utf8");
    expect(mockShareLocalFile).toHaveBeenCalledTimes(1);

    const csv = mockWritten.content;
    expect(csv).toContain("Date,Type,Category,Amount,Description");
    expect(csv).toContain("Salary");
    expect(csv).toContain("Food");
    // Grand-total block rows are present
    expect(csv).toMatch(/Income Total/);
  });

  it("does not stamp a backup for CSV (entries-only)", async () => {
    await exportSpreadsheet("csv");
    expect(mockRecordBackup).not.toHaveBeenCalled();
  });
});

describe("exportSpreadsheet - XLSX", () => {
  const parseWorkbook = () => XLSX.read(mockWritten.content, { type: "base64" });

  it("writes a multi-sheet workbook with the documented sheets", async () => {
    const result = await exportSpreadsheet("xlsx");

    expect(result.format).toBe("xlsx");
    expect(mockWritten.encoding).toBe("base64");
    const wb = parseWorkbook();
    expect(wb.SheetNames).toEqual(
      expect.arrayContaining([
        "Budget Entries",
        "Budget Limits",
        "Debts",
        "Payments",
        "Savings Goals",
        "Asset Accounts",
      ])
    );
  });

  it("includes debt data and a Total row in the Debts sheet", async () => {
    await exportSpreadsheet("xlsx");
    const wb = parseWorkbook();
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets["Debts"]);
    expect(rows.find((r) => r.ID === "d1")).toMatchObject({
      Name: "Car Loan",
      Balance: 5000,
    });
    expect(rows.some((r) => r.ID === "Total")).toBe(true);
  });

  it("writes an APY column on the Asset Accounts sheet", async () => {
    await exportSpreadsheet("xlsx");
    const wb = parseWorkbook();
    const header = XLSX.utils.sheet_to_json<string[]>(wb.Sheets["Asset Accounts"], {
      header: 1,
    })[0];
    expect(header).toEqual(expect.arrayContaining(["EmergencyFund", "APY"]));
  });

  it("writes the purchase-planner Priority column on the Savings Goals sheet, blank when unranked", async () => {
    const goalStorage = require("../../storage/savingsGoalStorage");
    (goalStorage.getSavingsGoals as jest.Mock).mockResolvedValueOnce([
      {
        id: "g-ranked",
        name: "Bike",
        category: "other",
        targetAmount: 600,
        currentAmount: 100,
        priority: 2,
        usesPerMonth: 20,
        usefulLifeYears: 3,
        createdAt: "2026-06-01T00:00:00.000Z",
        updatedAt: "2026-06-01T00:00:00.000Z",
      },
      {
        id: "g-unranked",
        name: "Trip",
        category: "travel",
        targetAmount: 3000,
        currentAmount: 0,
        createdAt: "2026-06-02T00:00:00.000Z",
        updatedAt: "2026-06-02T00:00:00.000Z",
      },
    ]);
    await exportSpreadsheet("xlsx");
    const wb = parseWorkbook();
    const sheet = wb.Sheets["Savings Goals"];
    const header = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 })[0];
    expect(header).toEqual(
      expect.arrayContaining(["TargetDate", "Priority", "UsesPerMonth", "UsefulLifeYears", "CreatedAt"])
    );
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
    const ranked = rows.find((r) => r.ID === "g-ranked");
    expect(ranked).toMatchObject({ Priority: 2, UsesPerMonth: 20, UsefulLifeYears: 3 });
    const unranked = rows.find((r) => r.ID === "g-unranked");
    expect(unranked).toMatchObject({ Priority: "", UsesPerMonth: "", UsefulLifeYears: "" });
  });

  it("stamps a backup for XLSX", async () => {
    await exportSpreadsheet("xlsx");
    expect(mockRecordBackup).toHaveBeenCalledTimes(1);
  });

  it("marks the export partial when a section fails to load", async () => {
    mockGetDebts.mockRejectedValueOnce(new Error("storage boom"));
    const result = await exportSpreadsheet("xlsx");
    expect(result.partial).toBe(true);
    expect(result.missingSections).toContain("Debts");
  });
});

describe("exportSpreadsheet - XLSX presentation (display-only)", () => {
  // cellStyles/cellNF so the reader restores !cols, !rows outline levels and
  // number formats (the default read drops them).
  const parseWorkbook = () =>
    XLSX.read(mockWritten.content, { type: "base64", cellStyles: true, cellNF: true });

  it("auto-sizes columns on every sheet", async () => {
    await exportSpreadsheet("xlsx");
    const wb = parseWorkbook();
    for (const name of wb.SheetNames) {
      const cols = wb.Sheets[name]["!cols"];
      expect(Array.isArray(cols)).toBe(true);
      // Every column has a positive width within the clamped range.
      for (const col of cols as XLSX.ColInfo[]) {
        expect(col.wch).toBeGreaterThanOrEqual(8);
        expect(col.wch).toBeLessThanOrEqual(48);
      }
    }
  });

  it("groups each month's rows into a collapsible outline on Budget Entries", async () => {
    await exportSpreadsheet("xlsx");
    const wb = parseWorkbook();
    const rows = wb.Sheets["Budget Entries"]["!rows"] as XLSX.RowInfo[] | undefined;
    expect(rows).toBeDefined();
    // At least one transaction row is grouped at outline level 1.
    expect((rows ?? []).some((r) => r && r.level === 1)).toBe(true);
  });

  it("formats money columns on xlsx-only sheets with a currency-neutral number format", async () => {
    await exportSpreadsheet("xlsx");
    const wb = parseWorkbook();
    // Debts.Balance is a money column -> the fixture's 5000 cell is formatted.
    const debts = wb.Sheets["Debts"];
    const range = XLSX.utils.decode_range(debts["!ref"] as string);
    let balanceCol = -1;
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const header = debts[XLSX.utils.encode_cell({ r: 0, c })];
      if (header && header.v === "Balance") balanceCol = c;
    }
    expect(balanceCol).toBeGreaterThanOrEqual(0);
    const cell = debts[XLSX.utils.encode_cell({ r: 1, c: balanceCol })];
    expect(cell.t).toBe("n");
    expect(String(cell.z)).toContain("0.00");
  });

  it("leaves the Budget Entries Amount column unformatted (shared with CSV)", async () => {
    await exportSpreadsheet("xlsx");
    const wb = parseWorkbook();
    const entries = wb.Sheets["Budget Entries"];
    const range = XLSX.utils.decode_range(entries["!ref"] as string);
    let amountCol = -1;
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const header = entries[XLSX.utils.encode_cell({ r: 0, c })];
      if (header && header.v === "Amount") amountCol = c;
    }
    expect(amountCol).toBeGreaterThanOrEqual(0);
    // The first transaction row's Amount cell carries no currency number
    // format (a format here would leak into the CSV export text).
    const cell = entries[XLSX.utils.encode_cell({ r: 1, c: amountCol })];
    if (cell && cell.t === "n") {
      expect(cell.z == null || !String(cell.z).includes("#,##0.00")).toBe(true);
    }
  });
});
