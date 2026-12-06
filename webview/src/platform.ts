// The core's Platform, for a page in the Android app's WebView (over window.KimyouNative, which is
// android/.../webview/WebBridge.kt) or, during `just dev`, in a desktop browser (over localStorage).
import type { Platform } from '@core';

interface AndroidBridge {
  getToken(): string;
  setToken(token: string): void;
  setUserId(id: number): void;
  appVersion(): string;
}

declare global {
  interface Window {
    KimyouNative?: AndroidBridge;
  }
}

const TOKEN_KEY = 'kimyou.token';
const DEVICE_KEY = 'kimyou.device-id';

export function webPlatform(): Platform {
  const bridge = window.KimyouNative;
  return {
    readToken: () => (bridge ? bridge.getToken() : (localStorage.getItem(TOKEN_KEY) ?? '')),
    saveToken: token => (bridge ? bridge.setToken(token) : localStorage.setItem(TOKEN_KEY, token)),
    rememberUserId: id => bridge?.setUserId(id),
    deviceId() {
      let id = localStorage.getItem(DEVICE_KEY);
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    },
    appVersion: () => (bridge ? bridge.appVersion() : 'dev'),
  };
}

export function runningInApp(): boolean {
  return window.KimyouNative !== undefined;
}
