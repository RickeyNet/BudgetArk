/**
 * BudgetArk - Email composer stand-in (desktop / web)
 * File: src/platform/web/emailLink.ts
 *
 * `react-native-email-link` picks among installed phone mail apps. On a
 * desktop the equivalent is the OS default mail handler, reached with a
 * mailto: link. Nothing is sent by the app itself - the user's mail client
 * opens with the draft, same as on the phone.
 */

import { Linking } from "react-native";

type ComposeOptions = {
  to?: string;
  subject?: string;
  body?: string;
  title?: string;
  removeText?: boolean;
};

export const openComposer = async (options: ComposeOptions): Promise<void> => {
  const params: string[] = [];
  if (options.subject) params.push(`subject=${encodeURIComponent(options.subject)}`);
  if (options.body) params.push(`body=${encodeURIComponent(options.body)}`);
  const query = params.length > 0 ? `?${params.join("&")}` : "";
  await Linking.openURL(`mailto:${encodeURIComponent(options.to ?? "")}${query}`);
};
