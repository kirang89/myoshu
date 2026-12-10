/**
 * What the core needs from the app around it. The host owns signing in: it gets, keeps and renews
 * the OGS token, and the core only reads it. The Android app implements this over the WebView's
 * bridge; a desktop browser during development implements it over localStorage.
 */
export interface Platform {
  /** The current OGS access token, or '' when nobody is signed in. */
  readToken(): string;
  /** OGS refused the token, so the person has to sign in again. */
  tokenRefused(): void;
  /** A stable id for this install, which OGS asks for when the socket logs in. */
  deviceId(): string;
  appVersion(): string;
  /**
   * Where OGS is: https://online-go.com (OGS_SERVER), or another server that speaks its API, such
   * as the fake one development builds can be pointed at (tools/fake-ogs.ts). The socket is at the
   * same address.
   */
  ogsServer(): string;
  /**
   * Text the core keeps between runs, such as the profile it last fetched, so a screen can show
   * it at once and check OGS behind it. Null for a key never saved. Losing it costs only a
   * request: it's a cache, not a record.
   */
  loadStored(key: string): string | null;
  saveStored(key: string, text: string): void;
  removeStored(key: string): void;
}
