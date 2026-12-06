/**
 * BudgetArk - TCP socket stand-in (desktop / web)
 * File: src/platform/web/tcpSocket.ts
 *
 * Placeholder for `react-native-tcp-socket` until the desktop main process
 * grows a socket bridge (partner sync and Teller mTLS - phase 3 of the
 * desktop plan). A browser renderer cannot open raw sockets, so every entry
 * point throws a recognisable error instead of pretending to connect;
 * callers already treat a failed connect as "sync unavailable".
 */

export class DesktopSocketsUnavailableError extends Error {
  constructor() {
    super("Network sockets are not available in this build yet");
    this.name = "DesktopSocketsUnavailableError";
  }
}

const unavailable = (): never => {
  throw new DesktopSocketsUnavailableError();
};

const TcpSocket = {
  createServer: unavailable,
  createConnection: unavailable,
  connectTLS: unavailable,
  connect: unavailable,
};

export default TcpSocket;
