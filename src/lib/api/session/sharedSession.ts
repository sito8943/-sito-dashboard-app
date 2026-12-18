import {
  HttpClient,
  HttpError,
  migrateLegacySession,
  SessionManager,
  type SessionRefresher,
  type SessionStorageLike,
} from "@sito/app-core";

import type { SharedSession, SharedSessionOptions } from "./types";
import { removeLegacyKeys, resolveExpiry, writeLegacyKeys } from "./utils";

const registry = new Map<string, SharedSession>();

const createMemoryStorage = (): SessionStorageLike => {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
};

const getLocalStorage = (): SessionStorageLike =>
  typeof window === "undefined" ? createMemoryStorage() : window.localStorage;

const isOptionalString = (field: unknown) =>
  field === undefined || field === null || typeof field === "string";

const isRefreshPayload = (
  value: unknown,
): value is {
  token: string;
  refreshToken?: string | null;
  accessTokenExpiresAt?: string | null;
} => {
  if (typeof value !== "object" || value === null) return false;
  const maybe = value as Record<string, unknown>;
  return (
    typeof maybe.token === "string" &&
    maybe.token.length > 0 &&
    isOptionalString(maybe.refreshToken) &&
    isOptionalString(maybe.accessTokenExpiresAt)
  );
};

const splitUrl = (url: string): { baseUrl: string; path: string } => {
  try {
    const parsed = new URL(url);
    return {
      baseUrl: parsed.origin,
      path: `${parsed.pathname}${parsed.search}`,
    };
  } catch {
    return { baseUrl: "", path: url };
  }
};

/**
 * Refresh call run by the SessionManager. It throws `HttpError`s (status 0 for
 * network failures, the server status otherwise, `X-Request-Id` kept) because
 * the SessionManager classifies retry/cooldown/sign-out by that type.
 */
const createRefresher = (refreshUrl: string): SessionRefresher => {
  const { baseUrl, path } = splitUrl(refreshUrl);
  const http = new HttpClient({ baseUrl });

  return async (refreshToken) => {
    const data = await http.post<unknown>(
      path,
      { refreshToken },
      { auth: false },
    );
    // A 2xx with a malformed body is a server hiccup: retryable, never fatal
    if (!isRefreshPayload(data))
      throw new HttpError(502, "Invalid response payload");

    // The server may omit the refresh token on rotation: keep the current one
    const nextRefreshToken =
      data.refreshToken === undefined ? refreshToken : data.refreshToken;
    return {
      accessToken: data.token,
      refreshToken: nextRefreshToken?.length ? nextRefreshToken : null,
      accessTokenExpiresAt: resolveExpiry(
        data.token,
        data.accessTokenExpiresAt,
      ),
    };
  };
};

/**
 * One `SessionManager` per storage key, shared by every `APIClient` (and the
 * `AuthProvider`) that points at it: refresh is single-flight across all of
 * them, as refresh tokens rotate. The first client to register a key decides
 * its refresh endpoint, retry policy and legacy key names.
 * @param options - session options of the registering client
 * @returns the shared session and its helpers
 */
export const getSharedSession = (
  options: SharedSessionOptions,
): SharedSession => {
  const existing = registry.get(options.storageKey);
  if (existing) return existing;

  const local = getLocalStorage();
  const volatile =
    options.volatileWhenNotRemembered && typeof window !== "undefined"
      ? window.sessionStorage
      : local;

  const session = new SessionManager({
    storageKey: options.storageKey,
    refresher: createRefresher(options.refreshUrl),
    persistentStorage: local,
    volatileStorage: volatile,
    // Date.now is read at call time so fake timers keep working
    now: () => Date.now(),
    refreshMaxRetries: options.refreshMaxRetries,
    refreshRetryDelayMs: options.refreshRetryDelayMs,
    refreshRetryBackoffMultiplier: options.refreshRetryBackoffMultiplier,
    refreshCooldownMs: options.refreshRetryCooldownMs,
  });

  const mirror = () => {
    if (options.mirrorLegacy)
      writeLegacyKeys(options.legacyKeys, local, session.getTokens());
  };

  const migrate = () => {
    if (!options.migrateLegacy || session.hasSession()) return;
    const migrated = migrateLegacySession(session, {
      keys: {
        accessToken: options.legacyKeys.accessToken,
        remember: options.legacyKeys.remember,
        refreshToken: options.legacyKeys.refreshToken,
        expiresAt: options.legacyKeys.expiresAt,
      },
      storage: local,
      // Both stores are localStorage unless volatile mode is on, so the legacy
      // "remember" flag is kept as is without logging anyone out. In volatile
      // mode a legacy session stays persistent (the old app never used
      // sessionStorage), so nobody is signed out by the upgrade.
      honorRemember: !options.volatileWhenNotRemembered,
    });
    // migrateLegacySession deletes the legacy keys after notifying: write the
    // mirror again so readers of the legacy keys still find the session
    if (migrated) mirror();
  };

  const clearLegacy = () => removeLegacyKeys(options.legacyKeys, local);

  const entry: SharedSession = { session, options, migrate, clearLegacy };
  registry.set(options.storageKey, entry);

  migrate();
  session.subscribe(() => mirror());
  return entry;
};

/** @returns the already registered session of a key, if any */
export const findSharedSession = (storageKey: string) =>
  registry.get(storageKey);

/** Forgets every shared session (tests only; storage is left untouched). */
export const resetSharedSessions = () => registry.clear();
