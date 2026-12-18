import type { SessionManager } from "@sito/app-core";

/** Plain error shape thrown by {@link APIClient} (never an `Error` instance). */
export type PlainApiError = {
  status: number;
  message: string;
  requestId?: string;
};

/** Legacy localStorage key names of the pre-1.1.0 session (4 loose keys). */
export type LegacySessionStorageKeys = {
  accessToken: string;
  remember: string;
  refreshToken: string;
  expiresAt: string;
};

export type SharedSessionOptions = {
  /** Key of the single JSON entry that holds the session. */
  storageKey: string;
  legacyKeys: LegacySessionStorageKeys;
  /** Resolved absolute-or-relative URL of the refresh endpoint. */
  refreshUrl: string;
  refreshMaxRetries: number;
  refreshRetryDelayMs: number;
  refreshRetryBackoffMultiplier: number;
  refreshRetryCooldownMs: number;
  /** Migrate the legacy keys into the session (default true). */
  migrateLegacy: boolean;
  /** Keep writing the legacy keys on every session change (default true). */
  mirrorLegacy: boolean;
  /** Store sessions saved without "remember" in sessionStorage (default false). */
  volatileWhenNotRemembered: boolean;
};

export type SharedSession = {
  session: SessionManager;
  options: SharedSessionOptions;
  /** Migrates the legacy keys when the session is empty. */
  migrate: () => void;
  /** Removes the legacy keys. */
  clearLegacy: () => void;
};
