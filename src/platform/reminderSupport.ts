/**
 * BudgetArk - Reminder support
 * File: src/platform/reminderSupport.ts
 *
 * Whether this build can deliver reminder notifications. Phones can. The
 * desktop app cannot do it reliably (it can only notify while it happens
 * to be open), so it does not offer reminders at all: screens read this
 * flag and leave out the reminder settings and offers rather than show
 * switches that can never be turned on.
 *
 * In-app prompts that need no notification (the "minimum due today"
 * dialog, the keep-alive banner) are unaffected.
 */

import { Platform } from "react-native";

export const REMINDERS_SUPPORTED = Platform.OS !== "web";
