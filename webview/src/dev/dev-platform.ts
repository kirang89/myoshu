// The core's Platform in a desktop browser: the token is pasted in the settings page and kept in
// localStorage. Only for development; the Android app signs in natively.
import type { Platform } from '@core';

const TOKEN_KEY = 'kimyou.token';
const DEVICE_KEY = 'kimyou.device-id';

export interface DevPlatform extends Platform {
  saveToken(token: string): void;
}

export function devPlatform(): DevPlatform {
  return {
    readToken: () => localStorage.getItem(TOKEN_KEY) ?? '',
    saveToken: token => localStorage.setItem(TOKEN_KEY, token.trim()),
    tokenRefused: () => localStorage.removeItem(TOKEN_KEY),
    deviceId() {
      let id = localStorage.getItem(DEVICE_KEY);
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    },
    appVersion: () => 'dev',
    loadStored: key => localStorage.getItem(key),
    saveStored: (key, text) => localStorage.setItem(key, text),
  };
}
