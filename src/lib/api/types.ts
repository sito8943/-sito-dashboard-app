// @sito/dashboard
import { SortOrder } from "@sito/dashboard";
import type { RequestConfig } from "./utils/services";

export type APIError = {
  kind: string;
  message: string;
};

export type QueryResult<TDto> = {
  sort: keyof TDto;
  order: "asc" | "desc";
  currentPage: number;
  pageSize: number;
  totalElements: number;
  totalPages: number;
  items: TDto[];
};

export type QueryParam<TDto> = {
  sortingBy?: keyof TDto;
  sortingOrder?: SortOrder;
  currentPage?: number;
  pageSize?: number;
};

export type RangeValue<T> = {
  start: T;
  end: T;
};

export type APIClientAuthConfig = {
  rememberKey?: string;
  refreshTokenKey?: string;
  accessTokenExpiresAtKey?: string;
  /** Path relative to the client's base URL, or an absolute URL (e.g. a separate auth server). */
  refreshEndpoint?: string;
  refreshExpirySkewMs?: number;
  refreshMaxRetries?: number;
  refreshRetryDelayMs?: number;
  refreshRetryBackoffMultiplier?: number;
  refreshRetryCooldownMs?: number;
  /**
   * Key of the single JSON entry that holds the session (app-core
   * `SessionManager`). Default `${userKey}:session`. Every client, and the
   * `AuthProvider`, of one app must resolve to the same key.
   */
  sessionStorageKey?: string;
  /**
   * Move a pre-1.1.0 session (the `user`, remember, refresh-token and
   * expiry keys) into the new entry the first time it is found. Default
   * `true`; existing users stay signed in.
   */
  migrateLegacySession?: boolean;
  /**
   * Keep writing the pre-1.1.0 keys on every session change, for code that
   * still reads them and for rolling back to an older release. Default
   * `true`.
   */
  mirrorLegacyKeys?: boolean;
  /**
   * Store sessions signed in without "remember me" in `sessionStorage`
   * (gone when the tab closes). Default `false`: like before 1.1.0, every
   * session lives in `localStorage` and `remember` is only a flag.
   */
  volatileWhenNotRemembered?: boolean;
};

export type APIClientAuthMode = "none" | "access-token" | "cookie";

export type APIClientOptions = {
  baseUrl: string;
  userKey?: string;
  authMode?: APIClientAuthMode;
  tokenAcquirer?: (useCookie?: boolean) => RequestConfig | undefined;
  authConfig?: APIClientAuthConfig;
};

export type APIClientRequestOptions = {
  authMode?: APIClientAuthMode;
  requestConfig?: RequestConfig;
};
