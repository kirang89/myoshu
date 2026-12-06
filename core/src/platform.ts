/**
 * What the core needs from the app around it. The WebView implements it over the Android bridge
 * (or localStorage in a desktop browser); a native host would implement the same.
 */
export interface Platform {
  /** The OGS access token, or '' before one is saved. */
  readToken(): string;
  saveToken(token: string): void;
  /** Tells the host whose turn to look for when it checks games in the background. */
  rememberUserId(id: number): void;
  /** A stable id for this install, which OGS asks for when the socket logs in. */
  deviceId(): string;
  appVersion(): string;
}
