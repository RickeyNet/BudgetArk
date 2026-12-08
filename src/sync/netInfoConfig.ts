/**
 * BudgetArk - NetInfo Configuration
 * File: src/sync/netInfoConfig.ts
 *
 * The one NetInfo.configure call. NetInfo.configure replaces the whole
 * configuration with its defaults plus what it is given, so every caller
 * has to pass the same options - hence one function instead of a call per
 * module.
 *
 * reachabilityShouldRun is deliberately false. Where the OS doesn't report
 * internet reachability itself (iOS), NetInfo's default is to request
 * https://clients3.google.com/generate_204 on every connectivity change to
 * find out - a request to a destination outside the egress allowlist
 * (CLAUDE.md rule 4), made with no disclosure. Nothing here reads
 * isInternetReachable: sync only needs the Wi-Fi state and the SSID.
 * egressAllowlist.test.ts pins this.
 */

import NetInfo from "@react-native-community/netinfo";

export const NETINFO_CONFIG = {
  /** Auto-sync and pairing compare the SSID to the paired home network. */
  shouldFetchWiFiSSID: true,
  reachabilityShouldRun: (): boolean => false,
} as const;

/** Call at module load, before any NetInfo.fetch() or addEventListener. */
export const configureNetInfo = (): void => {
  NetInfo.configure(NETINFO_CONFIG);
};
