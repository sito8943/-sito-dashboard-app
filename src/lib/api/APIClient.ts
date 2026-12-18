// services
import {
  makeRequest,
  Methods,
  RequestConfig,
  RequestOptions,
  ResponseValidator,
} from "./utils/services";

// types
import { BaseEntityDto, BaseFilterDto, QueryParam, QueryResult } from "@/lib";
import type { SessionManager } from "@sito/app-core";
import {
  APIClientAuthConfig,
  APIClientAuthMode,
  APIClientOptions,
  APIClientRequestOptions,
} from "./types";
import {
  getAuthorizationHeader,
  omitBearerAuthorization,
} from "./authorizationHeader";
import { isDefinitiveAuthSessionError } from "./authSessionError";
import { getSharedSession, toPlainError, type SharedSession } from "./session";

// utils
import { parseQueries } from "./utils";

/**
 * @class APIClient
 * @description it has all base methods
 */
export class APIClient {
  baseUrl: string;
  userKey: string;
  rememberKey: string;
  refreshTokenKey: string;
  accessTokenExpiresAtKey: string;
  refreshEndpoint: string;
  refreshExpirySkewMs: number;
  refreshMaxRetries: number;
  refreshRetryDelayMs: number;
  refreshRetryBackoffMultiplier: number;
  refreshRetryCooldownMs: number;
  defaultAuthMode: APIClientAuthMode;
  /** @deprecated Use per-request `authMode` instead. */
  secured: boolean;
  tokenAcquirer!: (useCookie?: boolean) => RequestConfig | undefined;
  /**
   * @deprecated Refresh is single-flight per storage key inside the shared
   * `SessionManager` now. Kept (always empty) so existing code compiles.
   */
  static refreshInFlight: Map<string, Promise<void>> = new Map();
  /**
   * @deprecated The refresh cooldown lives in the shared `SessionManager`
   * now. Kept (always empty) so existing code compiles.
   */
  static refreshCooldowns: Map<
    string,
    {
      until: number;
      error: { status: number; message: string; requestId?: string };
      refreshToken: string;
    }
  > = new Map();
  /**
   * Token owner shared by every client with the same session storage key:
   * storage, expiry, single-flight refresh, retry and cooldown.
   */
  readonly session: SessionManager;
  private readonly shared: SharedSession;
  /** Key of the single JSON entry that holds the session. */
  sessionStorageKey: string;
  /**
   * @param baseUrl the base url of the server
   * @param userKey the local storage user key
   * @param secured - Deprecated. Sets the default auth mode for requests when
   * no per-request `authMode` override is provided.
   * @param tokenAcquirer custom token acquirer
   */
  constructor(options: APIClientOptions);
  constructor(
    baseUrl: string,
    userKey?: string,
    secured?: boolean,
    tokenAcquirer?: (useCookie?: boolean) => RequestConfig | undefined,
    authConfig?: APIClientAuthConfig,
  );
  constructor(
    optionsOrBaseUrl: APIClientOptions | string,
    userKey = "user",
    secured = true,
    tokenAcquirer?: (useCookie?: boolean) => RequestConfig | undefined,
    authConfig: APIClientAuthConfig = {},
  ) {
    const options: APIClientOptions =
      typeof optionsOrBaseUrl === "string"
        ? {
            baseUrl: optionsOrBaseUrl,
            userKey,
            authMode: secured ? "access-token" : "none",
            tokenAcquirer,
            authConfig,
          }
        : optionsOrBaseUrl;
    const resolvedUserKey = options.userKey ?? "user";
    const resolvedAuthConfig = options.authConfig ?? {};
    this.baseUrl = options.baseUrl;
    this.defaultAuthMode = options.authMode ?? "access-token";
    /** @deprecated Use per-request `authMode` instead. */
    this.secured = this.defaultAuthMode !== "none";
    this.userKey = resolvedUserKey;
    this.rememberKey =
      resolvedAuthConfig.rememberKey ?? `${resolvedUserKey}_remember`;
    this.refreshTokenKey =
      resolvedAuthConfig.refreshTokenKey ?? `${resolvedUserKey}_refreshToken`;
    this.accessTokenExpiresAtKey =
      resolvedAuthConfig.accessTokenExpiresAtKey ??
      `${resolvedUserKey}_accessTokenExpiresAt`;
    this.refreshEndpoint = resolvedAuthConfig.refreshEndpoint ?? "auth/refresh";
    this.refreshExpirySkewMs = resolvedAuthConfig.refreshExpirySkewMs ?? 5000;
    this.refreshMaxRetries = resolvedAuthConfig.refreshMaxRetries ?? 2;
    this.refreshRetryDelayMs = resolvedAuthConfig.refreshRetryDelayMs ?? 400;
    this.refreshRetryBackoffMultiplier =
      resolvedAuthConfig.refreshRetryBackoffMultiplier ?? 3;
    this.refreshRetryCooldownMs =
      resolvedAuthConfig.refreshRetryCooldownMs ?? 20000;
    this.sessionStorageKey =
      resolvedAuthConfig.sessionStorageKey ?? `${resolvedUserKey}:session`;
    this.shared = getSharedSession({
      storageKey: this.sessionStorageKey,
      legacyKeys: {
        accessToken: this.userKey,
        remember: this.rememberKey,
        refreshToken: this.refreshTokenKey,
        expiresAt: this.accessTokenExpiresAtKey,
      },
      refreshUrl: this.buildUrl(this.refreshEndpoint),
      refreshMaxRetries: this.refreshMaxRetries,
      refreshRetryDelayMs: this.refreshRetryDelayMs,
      refreshRetryBackoffMultiplier: this.refreshRetryBackoffMultiplier,
      refreshRetryCooldownMs: this.refreshRetryCooldownMs,
      migrateLegacy: resolvedAuthConfig.migrateLegacySession ?? true,
      mirrorLegacy: resolvedAuthConfig.mirrorLegacyKeys ?? true,
      volatileWhenNotRemembered:
        resolvedAuthConfig.volatileWhenNotRemembered ?? false,
    });
    this.session = this.shared.session;
    this.tokenAcquirer =
      options.tokenAcquirer ?? this.defaultTokenAcquirer.bind(this);
  }

  defaultTokenAcquirer(useCookie?: boolean): RequestConfig | undefined {
    if (useCookie) return { credentials: "include" };
    this.ensureSession();
    const token = this.session.getTokens()?.accessToken;
    if (typeof token === "string" && token.length)
      return { Authorization: `Bearer ${token}` };

    return undefined;
  }

  private buildUrl(endpoint: string) {
    if (/^https?:\/\//i.test(endpoint)) return endpoint;
    const trimmedBaseUrl = this.baseUrl.endsWith("/")
      ? this.baseUrl.slice(0, -1)
      : this.baseUrl;
    const normalizedEndpoint = endpoint.startsWith("/")
      ? endpoint
      : `/${endpoint}`;
    return `${trimmedBaseUrl}${normalizedEndpoint}`;
  }

  /** Moves a legacy session into the SessionManager when it has none. */
  private ensureSession() {
    this.shared.migrate();
  }

  private getRefreshToken() {
    this.ensureSession();
    return this.session.getTokens()?.refreshToken ?? undefined;
  }

  private canRefresh() {
    return !!this.getRefreshToken();
  }

  private getAccessTokenExpiryTimestamp() {
    // Already resolved when stored: the token's own `exp` wins over the
    // zone-less `accessTokenExpiresAt`
    return this.session.getTokens()?.accessTokenExpiresAt ?? undefined;
  }

  private shouldRefreshBeforeRequest() {
    if (!this.getRefreshToken()) return false;

    const expiresAtTimestamp = this.getAccessTokenExpiryTimestamp();
    if (expiresAtTimestamp === undefined) return false;

    return Date.now() >= expiresAtTimestamp - this.refreshExpirySkewMs;
  }

  private isAccessTokenExpired() {
    const expiresAtTimestamp = this.getAccessTokenExpiryTimestamp();
    if (expiresAtTimestamp === undefined) return false;
    return Date.now() >= expiresAtTimestamp;
  }

  /**
   * Refreshes through the shared SessionManager (single-flight, retry with
   * backoff, cooldown, sign-out on a rejected token).
   * @throws plain `{ status, message, requestId? }` error
   */
  private async refreshSession() {
    try {
      await this.session.refresh();
    } catch (error) {
      throw toPlainError(error);
    }
  }

  /**
   * The SessionManager signs out on 400/401/403, so those are final even when
   * the message alone would not say so.
   */
  private isFinalRefreshError(error: { status: number; message: string }) {
    return isDefinitiveAuthSessionError(error) || error.status === 400;
  }

  private isRequestOptions(config: RequestConfig): config is RequestOptions {
    if (Array.isArray(config)) return false;
    if (config instanceof Headers) return false;
    return (
      typeof config === "object" &&
      config !== null &&
      ("headers" in config || "credentials" in config)
    );
  }

  private toRequestOptions(config?: RequestConfig): RequestOptions {
    if (!config) return {};
    if (this.isRequestOptions(config)) return config;
    return { headers: config };
  }

  private toHeaderRecord(headers?: HeadersInit): Record<string, string> {
    if (!headers) return {};
    if (headers instanceof Headers)
      return Object.fromEntries(headers.entries());
    if (Array.isArray(headers)) return Object.fromEntries(headers);
    return headers;
  }

  private getRequestAuthorization(config?: RequestConfig) {
    return getAuthorizationHeader(
      this.toHeaderRecord(this.toRequestOptions(config).headers),
    );
  }

  private isAPIClientRequestOptions(
    config?: RequestConfig | APIClientRequestOptions,
  ): config is APIClientRequestOptions {
    return (
      typeof config === "object" &&
      config !== null &&
      ("authMode" in config || "requestConfig" in config)
    );
  }

  private resolveAuthMode(
    config?: RequestConfig | APIClientRequestOptions,
  ): APIClientAuthMode {
    if (!this.isAPIClientRequestOptions(config) || !config.authMode)
      return this.defaultAuthMode;
    return config.authMode;
  }

  private resolveRequestConfig(
    config?: RequestConfig | APIClientRequestOptions,
  ): RequestConfig | undefined {
    if (!this.isAPIClientRequestOptions(config)) return config;
    return config.requestConfig;
  }

  private mergeRequestConfig(
    authMode: APIClientAuthMode,
    config?: RequestConfig,
  ): RequestConfig | undefined {
    const securedConfig =
      authMode === "cookie"
        ? { credentials: "include" as const }
        : authMode === "access-token"
          ? this.tokenAcquirer()
          : undefined;
    const securedOptions = this.toRequestOptions(securedConfig);
    const customOptions = this.toRequestOptions(config);
    const securedHeaders = this.toHeaderRecord(securedOptions.headers);
    const customHeaders = this.toHeaderRecord(customOptions.headers);

    // The session token is read at send time, so a refreshed one is used even
    // when the caller passed a bearer it captured before the refresh.
    const mergedHeaders = {
      ...securedHeaders,
      ...(authMode === "access-token" &&
      getAuthorizationHeader(securedHeaders) !== undefined
        ? omitBearerAuthorization(customHeaders)
        : customHeaders),
    };

    const credentials = customOptions.credentials ?? securedOptions.credentials;
    const hasHeaders = Object.keys(mergedHeaders).length > 0;

    if (credentials)
      return hasHeaders
        ? { headers: mergedHeaders, credentials }
        : { credentials };

    if (hasHeaders) return mergedHeaders;
    return undefined;
  }

  private async makeRequestWithRefresh<TResponse, TBody = unknown>(
    endpoint: string,
    method: Methods,
    body?: TBody,
    authMode: APIClientAuthMode = this.defaultAuthMode,
    requestConfig?: RequestConfig,
    responseValidator?: ResponseValidator<TResponse>,
  ) {
    if (authMode === "access-token" && this.shouldRefreshBeforeRequest()) {
      try {
        await this.refreshSession();
      } catch (error) {
        if (
          this.isFinalRefreshError(
            error as { status: number; message: string },
          ) ||
          this.isAccessTokenExpired()
        )
          throw error;
      }
    }

    const sentConfig = this.mergeRequestConfig(authMode, requestConfig);
    let response = await makeRequest<TBody, TResponse>(
      this.buildUrl(endpoint),
      method,
      body,
      sentConfig,
      responseValidator,
    );

    if (
      authMode === "access-token" &&
      response.status === 401 &&
      this.canRefresh()
    ) {
      // Another request may have refreshed while this one was in flight: retry
      // with that token instead of rotating the session a second time.
      const tokenChangedSinceSent =
        this.getRequestAuthorization(sentConfig) !==
        this.getRequestAuthorization(
          this.mergeRequestConfig(authMode, requestConfig),
        );
      if (!tokenChangedSinceSent) {
        try {
          await this.refreshSession();
        } catch {
          return response;
        }
      }
      response = await makeRequest<TBody, TResponse>(
        this.buildUrl(endpoint),
        method,
        body,
        this.mergeRequestConfig(authMode, requestConfig),
        responseValidator,
      );
    }

    return response;
  }

  async doQuery<TResponse, TBody = unknown>(
    endpoint: string,
    method = Methods.GET,
    body?: TBody,
    requestConfig?: RequestConfig | APIClientRequestOptions,
  ) {
    const authMode = this.resolveAuthMode(requestConfig);
    const resolvedRequestConfig = this.resolveRequestConfig(requestConfig);
    const {
      data: result,
      status,
      error,
    } = await this.makeRequestWithRefresh<TResponse, TBody>(
      endpoint,
      method,
      body,
      authMode,
      resolvedRequestConfig,
    );

    if (error || status < 200 || status >= 300)
      throw (
        error ?? {
          status,
          message: String(status),
        }
      );

    return result as TResponse;
  }

  /**
   * @description Get all objects
   * @param endpoint - backed endpoint
   * @param query - query parameters
   * @returns Result list
   */
  async get<TDto extends BaseEntityDto, TFilter extends BaseFilterDto>(
    endpoint: string,
    query?: QueryParam<TDto>,
    filters?: TFilter,
    options?: APIClientRequestOptions,
  ) {
    const builtUrl = parseQueries<TDto, TFilter>(endpoint, query, filters);
    const authMode = this.resolveAuthMode(options);
    const requestConfig = this.resolveRequestConfig(options);

    const {
      data: result,
      error,
      status,
    } = await this.makeRequestWithRefresh<QueryResult<TDto>>(
      builtUrl,
      Methods.GET,
      undefined,
      authMode,
      requestConfig,
    );
    if (error || status < 200 || status >= 300 || !result)
      throw (
        error ?? {
          status,
          message: String(status),
        }
      );

    return result;
  }

  /**
   * @description Get entity by id
   * @param endpoint - backed endpoint
   * @param data - data to update
   * @returns updated entity
   */
  async patch<TDto, TUpdateDto>(
    endpoint: string,
    data: TUpdateDto,
    options?: APIClientRequestOptions,
  ): Promise<TDto> {
    const authMode = this.resolveAuthMode(options);
    const requestConfig = this.resolveRequestConfig(options);
    const {
      error,
      data: result,
      status,
    } = await this.makeRequestWithRefresh<TDto, TUpdateDto>(
      endpoint,
      Methods.PATCH,
      data,
      authMode,
      requestConfig,
    );

    if (error || result === null || result === undefined)
      throw (
        error ?? {
          status,
          message: "Unknown error",
        }
      );

    return result;
  }

  /**
   * @param endpoint - backend endpoint
   * @param  data - value to insert
   * @returns delete result
   */
  async delete(
    endpoint: string,
    data: number[],
    options?: APIClientRequestOptions,
  ) {
    const authMode = this.resolveAuthMode(options);
    const requestConfig = this.resolveRequestConfig(options);
    const {
      error,
      data: result,
      status,
    } = await this.makeRequestWithRefresh<number, number[]>(
      endpoint,
      Methods.DELETE,
      data,
      authMode,
      requestConfig,
    );

    if (error || result === null || result === undefined)
      throw (
        error ?? {
          status,
          message: "Unknown error",
        }
      );

    return result;
  }

  /**
   *
   * @param endpoint - backend endpoint
   * @param  data - value to insert
   * @returns inserted item
   */
  async post<TDto, TAddDto>(
    endpoint: string,
    data: TAddDto,
    options?: APIClientRequestOptions,
  ): Promise<TDto> {
    const authMode = this.resolveAuthMode(options);
    const requestConfig = this.resolveRequestConfig(options);
    const {
      error,
      data: result,
      status,
    } = await this.makeRequestWithRefresh<TDto, TAddDto>(
      endpoint,
      Methods.POST,
      data,
      authMode,
      requestConfig,
    );

    if (error || result === null || result === undefined)
      throw (
        error ?? {
          status,
          message: "Unknown error",
        }
      );

    return result;
  }
}
