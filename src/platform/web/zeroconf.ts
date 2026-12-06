/**
 * BudgetArk - Zeroconf stand-in (desktop / web)
 * File: src/platform/web/zeroconf.ts
 *
 * Placeholder for `react-native-zeroconf` until the desktop main process
 * provides mDNS (phase 3 of the desktop plan). It publishes nothing and
 * discovers nothing: a scan simply never resolves a peer, which
 * discoveryService already handles as "partner not found" via its timeout.
 * No packet leaves the machine from this file.
 */

type Listener = (...args: unknown[]) => void;

export default class Zeroconf {
  private listeners = new Map<string, Listener[]>();

  on(event: string, listener: Listener): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }

  removeAllListeners(event?: string): void {
    if (event === undefined) this.listeners.clear();
    else this.listeners.delete(event);
  }

  scan(_type?: string, _protocol?: string, _domain?: string): void {}

  stop(): void {}

  publishService(
    _type: string,
    _protocol: string,
    _domain: string,
    _name: string,
    _port: number,
    _txt?: Record<string, string>
  ): void {}

  unpublishService(_name: string): void {}
}
