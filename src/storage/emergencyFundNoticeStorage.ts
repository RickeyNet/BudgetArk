/**
 * BudgetArk - Emergency Fund Savings Notice Storage
 * File: src/storage/emergencyFundNoticeStorage.ts
 *
 * Whether the one-time Bridge notice about past Savings entries is settled on
 * this device: counted, dismissed, or never needed. Since 1.12.2 only marked
 * Savings entries count toward the emergency fund, so an updated phone can
 * show a lower fund; the notice says why. A flag only, no financial data.
 * Per-device: not synced, not exported; in debtStorage.RESET_KEYS.
 */

import * as EncryptedStorage from "./encryptedStorage";

const NOTICE_KEY = "@budgetark_ef_savings_notice" as const;

export const getEmergencyFundNoticeSettled = async (): Promise<boolean> =>
  (await EncryptedStorage.getItem(NOTICE_KEY)) === "true";

export const settleEmergencyFundNotice = async (): Promise<void> => {
  await EncryptedStorage.setItem(NOTICE_KEY, "true");
};
