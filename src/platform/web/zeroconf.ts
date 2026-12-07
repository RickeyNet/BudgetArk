/**
 * BudgetArk - Zeroconf stand-in (desktop / web)
 * File: src/platform/web/zeroconf.ts
 *
 * Stands in for `react-native-zeroconf` in the desktop app. The desktop
 * main process does the multicast DNS (desktop/main/mdns.ts): advertising
 * this computer's partner-sync server and finding the partner's, as the
 * same `_budgetark._tcp` service the phones use. This class gives
 * discoveryService.ts the methods and the "resolved" event it already
 * expects, so discovery code is shared with the phones unchanged.
 *
 * discoveryService keeps one instance for publishing and one for browsing,
 * and calls stop() on both; each instance therefore only stops what it
 * started itself.
 */

import { getDesktopBridge, type DesktopSyncFound } from "../desktopBridge";
import { onFound } from "./syncEvents";

type Listener = (...args: unknown[]) => void;

export default class Zeroconf {
  private listeners = new Map<string, Listener[]>();
  private stopFinding: (() => void) | null = null;
  private publishedName: string | null = null;

  on(event: string, listener: Listener): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }

  removeAllListeners(event?: string): void {
    if (event === undefined) this.listeners.clear();
    else this.listeners.delete(event);
  }

  private emit(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }

  /** Looks for `_budgetark._tcp` services; finds arrive as "resolved". */
  scan(_type?: string, _protocol?: string, _domain?: string): void {
    const bridge = getDesktopBridge();
    if (!bridge) {
      setTimeout(() => this.emit("error", new Error("Discovery unavailable")), 0);
      return;
    }
    this.stopFinding?.();
    this.stopFinding = onFound((service: DesktopSyncFound) => {
      // The shape react-native-zeroconf reports, as far as discovery reads it.
      this.emit("resolved", {
        name: `BudgetArk-${service.txt.userId.slice(0, 8)}`,
        host: service.host,
        port: service.port,
        addresses: [service.host],
        txt: service.txt,
      });
    });
    bridge.sync.browse().catch(() => this.emit("error", new Error("Discovery failed")));
  }

  stop(): void {
    if (this.stopFinding) {
      this.stopFinding();
      this.stopFinding = null;
      void getDesktopBridge()?.sync.stopBrowse().catch(() => {});
    }
  }

  publishService(
    _type: string,
    _protocol: string,
    _domain: string,
    name: string,
    port: number,
    txt?: Record<string, string>
  ): void {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    this.publishedName = name;
    bridge.sync
      .publish({
        instance: name,
        port,
        txt: { userId: txt?.userId ?? "", syncVersion: txt?.syncVersion ?? "1" },
      })
      .catch(() => this.emit("error", new Error("Advertising failed")));
  }

  unpublishService(name: string): void {
    if (this.publishedName !== name) return;
    this.publishedName = null;
    void getDesktopBridge()?.sync.unpublish().catch(() => {});
  }
}
