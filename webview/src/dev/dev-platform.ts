// The core's Platform in a desktop browser: the token is pasted in the settings page and kept in
// localStorage. Only for development; the Android app signs in natively.
import { OGS_SERVER } from '@core';
import type { Platform } from '@core';

const TOKEN_KEY = 'myoshu.token';
const DEVICE_KEY = 'myoshu.device-id';
/** Open the dev UI with ?ogs=http://localhost:8090 to use the fake OGS (just fake-ogs) instead of OGS. */
const SERVER = new URLSearchParams(location.search).get('ogs') ?? OGS_SERVER;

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
    ogsServer: () => SERVER,
    loadStored: key => localStorage.getItem(key),
    saveStored: (key, text) => localStorage.setItem(key, text),
    removeStored: key => localStorage.removeItem(key),
    // A desktop browser has nothing more durable to hand; records just get keys of their own.
    loadRecord: key => localStorage.getItem(`myoshu.record|${key}`),
    saveRecord(key, text) {
      try {
        localStorage.setItem(`myoshu.record|${key}`, text);
        return true;
      } catch {
        return false;
      }
    },
  };
}
