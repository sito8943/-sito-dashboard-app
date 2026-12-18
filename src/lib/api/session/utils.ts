import { getJwtExpiry, isHttpError, type SessionTokens } from "@sito/app-core";

import type { SessionDto } from "@/lib/entities";
import type { PlainApiError, LegacySessionStorageKeys } from "./types";

const readString = (value: unknown, key: string) => {
  if (typeof value !== "object" || value === null) return undefined;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" && field.length ? field : undefined;
};

/**
 * Maps any thrown value to the plain `{ status, message, requestId? }` shape
 * consumers of `APIClient` expect. Network failures (status 0) become 500,
 * as `makeRequest` always reported them.
 * @param error - caught value (`HttpError`, plain error or anything else)
 * @returns plain error
 */
export const toPlainError = (error: unknown): PlainApiError => {
  if (isHttpError(error))
    return {
      status: error.status === 0 ? 500 : error.status,
      message: error.message,
      ...(error.requestId ? { requestId: error.requestId } : {}),
    };

  const status =
    typeof error === "object" &&
    error !== null &&
    typeof (error as { status?: unknown }).status === "number"
      ? (error as { status: number }).status
      : 500;
  const requestId = readString(error, "requestId");
  return {
    status,
    message:
      readString(error, "message") ??
      (error instanceof Error ? error.message : "Unknown error occurred"),
    ...(requestId ? { requestId } : {}),
  };
};

/**
 * The token's own `exp` wins: `accessTokenExpiresAt` may come without a
 * time-zone offset and be read in local time.
 * @param accessToken - access token
 * @param accessTokenExpiresAt - date string sent by the server
 * @returns expiry in epoch milliseconds, or null when unknown
 */
export const resolveExpiry = (
  accessToken: string,
  accessTokenExpiresAt?: string | null,
): number | null => {
  const jwtExpiry = getJwtExpiry(accessToken);
  if (jwtExpiry !== null) return jwtExpiry;
  if (!accessTokenExpiresAt) return null;
  const parsed = Date.parse(accessTokenExpiresAt);
  return Number.isNaN(parsed) ? null : parsed;
};

/**
 * @param data - session returned by the server
 * @param remember - "remember me" choice
 * @returns tokens for the SessionManager
 */
export const toSessionTokens = (
  data: Pick<SessionDto, "token" | "refreshToken" | "accessTokenExpiresAt">,
  remember: boolean,
): SessionTokens => ({
  accessToken: data.token,
  refreshToken:
    typeof data.refreshToken === "string" && data.refreshToken.length
      ? data.refreshToken
      : null,
  accessTokenExpiresAt: resolveExpiry(data.token, data.accessTokenExpiresAt),
  remember,
});

/**
 * @param keys - legacy key names
 * @param storage - storage that holds them
 */
export const removeLegacyKeys = (
  keys: LegacySessionStorageKeys,
  storage: Pick<Storage, "removeItem">,
) => {
  [keys.accessToken, keys.remember, keys.refreshToken, keys.expiresAt].forEach(
    (key) => storage.removeItem(key),
  );
};

/**
 * Writes the session as the 4 legacy keys, so code that still reads them
 * (and a rollback to an older release) keeps working.
 * @param keys - legacy key names
 * @param storage - target storage
 * @param tokens - current tokens, or null to remove the keys
 */
export const writeLegacyKeys = (
  keys: LegacySessionStorageKeys,
  storage: Pick<Storage, "setItem" | "removeItem">,
  tokens: SessionTokens | null,
) => {
  if (!tokens) return removeLegacyKeys(keys, storage);
  storage.setItem(keys.accessToken, tokens.accessToken);
  storage.setItem(keys.remember, String(tokens.remember));
  if (tokens.refreshToken)
    storage.setItem(keys.refreshToken, tokens.refreshToken);
  else storage.removeItem(keys.refreshToken);
  if (tokens.accessTokenExpiresAt !== null)
    storage.setItem(
      keys.expiresAt,
      new Date(tokens.accessTokenExpiresAt).toISOString(),
    );
  else storage.removeItem(keys.expiresAt);
};
