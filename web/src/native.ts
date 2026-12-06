// The Android app's bridge (KimyouNative, added by MainActivity). In a desktop browser, during
// `just dev`, there is no bridge and the same settings live in localStorage instead.

interface NativeBridge {
  getToken(): string;
  setToken(token: string): void;
  /** Tells the app whose turn to look for in the background check. */
  setUserId(id: number): void;
  appVersion(): string;
}

declare global {
  interface Window {
    KimyouNative?: NativeBridge;
  }
}

const bridge = window.KimyouNative;
const TOKEN_KEY = 'kimyou.token';

export const inApp = bridge !== undefined;

export function getToken(): string {
  return bridge ? bridge.getToken() : (localStorage.getItem(TOKEN_KEY) ?? '');
}

export function setToken(token: string): void {
  if (bridge) {
    bridge.setToken(token);
  } else {
    localStorage.setItem(TOKEN_KEY, token);
  }
}

export function setUserId(id: number): void {
  bridge?.setUserId(id);
}

export function appVersion(): string {
  return bridge ? bridge.appVersion() : 'dev';
}

/** A stable id for this install, which OGS asks for when the socket authenticates. */
export function deviceId(): string {
  const key = 'kimyou.device-id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(key, id);
  }
  return id;
}
