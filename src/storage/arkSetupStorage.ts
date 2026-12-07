/**
 * BudgetArk - Ark Setup Prompt Flag
 * File: src/storage/arkSetupStorage.ts
 *
 * One-shot hand-off from onboarding to the Debt tab: when the user finishes
 * onboarding with "set up my Ark" chosen, App.tsx requests the prompt here and
 * DebtTrackerScreen consumes it on its next load (read-and-delete, so the
 * setup sheet opens exactly once). Lives in storage rather than a nav param
 * because onboarding swaps out the whole navigator before the tab mounts.
 */

import * as EncryptedStorage from "./encryptedStorage";

const OPEN_ARK_SETUP_ONCE_KEY = "@budgetark_open_ark_setup_once" as const;

export const requestArkSetupPrompt = async (): Promise<void> => {
  await EncryptedStorage.setItem(OPEN_ARK_SETUP_ONCE_KEY, "1");
};

export const consumeArkSetupPromptRequest = async (): Promise<boolean> => {
  const raw = await EncryptedStorage.getItem(OPEN_ARK_SETUP_ONCE_KEY);
  if (raw !== "1") return false;
  await EncryptedStorage.removeItem(OPEN_ARK_SETUP_ONCE_KEY);
  return true;
};
