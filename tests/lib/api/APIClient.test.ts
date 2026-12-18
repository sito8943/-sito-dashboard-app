import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { APIClient } from "@/lib/api/APIClient";
import { makeRequest, Methods } from "@/lib/api/utils/services";
import type { BaseEntityDto, BaseFilterDto } from "@/lib";
import type { HttpResponse } from "@/lib/api/utils/types";
import { resetSharedSessions } from "@/lib/api/session/sharedSession";

vi.mock("@/lib/api/utils/services", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/api/utils/services")
  >("@/lib/api/utils/services");

  return {
    ...actual,
    makeRequest: vi.fn(),
  };
});

const urlOf = (input: RequestInfo | URL) =>
  typeof input === "string"
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

const jsonBodyOf = (init?: RequestInit): unknown =>
  typeof init?.body === "string" ? JSON.parse(init.body) : undefined;

const jwtWithExp = (expiresAtMs: number) => {
  const encode = (value: object) =>
    btoa(JSON.stringify(value))
      .replace(/=+$/, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  return `${encode({ alg: "HS256" })}.${encode({
    exp: Math.floor(expiresAtMs / 1000),
  })}.signature`;
};

describe("APIClient", () => {
  const makeRequestMock = vi.mocked(makeRequest);

  type UserDto = BaseEntityDto & { name: string };
  type UserFilterDto = BaseFilterDto & { status?: string };

  // Refresh runs on app-core's HttpClient (global fetch). The tests keep
  // describing refresh responses through `makeRequestMock`, so fetch is bridged
  // to it: same url / method / body / call order as before the SessionManager.
  const bridgeFetchToMakeRequestMock = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const result = await makeRequestMock(
      urlOf(input),
      init?.method as Methods,
      jsonBodyOf(init),
      undefined,
      (() => true) as never,
    );
    const body = result.error ? { message: result.error.message } : result.data;
    return new Response(body === null ? null : JSON.stringify(body), {
      status: result.status,
      headers: result.error?.requestId
        ? { "X-Request-Id": result.error.requestId }
        : {},
    });
  };

  // What another tab running this release writes after rotating the session
  const otherTabRotatesSession = (
    accessToken: string,
    refreshToken: string,
    accessTokenExpiresAt?: string,
  ) =>
    localStorage.setItem(
      "user:session",
      JSON.stringify({
        accessToken,
        refreshToken,
        accessTokenExpiresAt: accessTokenExpiresAt
          ? Date.parse(accessTokenExpiresAt)
          : null,
        remember: true,
      }),
    );

  beforeEach(() => {
    localStorage.clear();
    resetSharedSessions();
    vi.stubGlobal("fetch", bridgeFetchToMakeRequestMock);
  });

  afterEach(() => {
    makeRequestMock.mockReset();
    resetSharedSessions();
    vi.unstubAllGlobals();
  });

  it("creates auth header from local storage token", () => {
    localStorage.setItem("user", "token-123");
    const client = new APIClient("https://api.test");

    expect(client.defaultTokenAcquirer()).toEqual({
      Authorization: "Bearer token-123",
    });
  });

  it("returns cookie credentials request config when requested", () => {
    const client = new APIClient("https://api.test");

    expect(client.defaultTokenAcquirer(true)).toEqual({
      credentials: "include",
    });
  });

  it("passes cookie credentials as fetch options", async () => {
    makeRequestMock.mockResolvedValue({
      data: { ok: true },
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test", "user", false);
    await client.doQuery(
      "/session",
      Methods.GET,
      undefined,
      client.defaultTokenAcquirer(true),
    );

    expect(makeRequestMock).toHaveBeenCalledWith(
      "https://api.test/session",
      Methods.GET,
      undefined,
      { credentials: "include" },
      undefined,
    );
  });

  it("merges secured header and custom header in doQuery", async () => {
    localStorage.setItem("user", "token-abc");
    makeRequestMock.mockResolvedValue({
      data: { ok: true },
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test");
    const result = await client.doQuery<{ ok: boolean }, { active: boolean }>(
      "/users",
      Methods.POST,
      { active: true },
      { "X-App": "dashboard" },
    );

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock).toHaveBeenCalledWith(
      "https://api.test/users",
      Methods.POST,
      { active: true },
      {
        Authorization: "Bearer token-abc",
        "X-App": "dashboard",
      },
      undefined,
    );
  });

  it("uses custom tokenAcquirer when provided", async () => {
    const customTokenAcquirer = vi.fn(() => ({
      Authorization: "Bearer custom-token",
    }));
    makeRequestMock.mockResolvedValue({
      data: { ok: true },
      status: 200,
      error: null,
    });

    const client = new APIClient(
      "https://api.test",
      "user",
      true,
      customTokenAcquirer,
    );

    await client.doQuery("/users");

    expect(customTokenAcquirer).toHaveBeenCalledOnce();
    expect(makeRequestMock).toHaveBeenCalledWith(
      "https://api.test/users",
      Methods.GET,
      undefined,
      { Authorization: "Bearer custom-token" },
      undefined,
    );
  });

  it("allows opting out of access-token auth per request", async () => {
    localStorage.setItem("user", "token-abc");
    makeRequestMock.mockResolvedValue({
      data: { ok: true },
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test");
    const result = await client.doQuery<{ ok: boolean }>(
      "/users",
      Methods.GET,
      undefined,
      {
        authMode: "none",
        requestConfig: { "X-App": "dashboard" },
      },
    );

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock).toHaveBeenCalledWith(
      "https://api.test/users",
      Methods.GET,
      undefined,
      { "X-App": "dashboard" },
      undefined,
    );
  });

  it("allows opting into access-token auth on a non-secured client", async () => {
    localStorage.setItem("user", "token-abc");
    makeRequestMock.mockResolvedValue({
      data: { ok: true },
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test", "user", false);
    const result = await client.doQuery<{ ok: boolean }>(
      "/users",
      Methods.GET,
      undefined,
      {
        authMode: "access-token",
      },
    );

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock).toHaveBeenCalledWith(
      "https://api.test/users",
      Methods.GET,
      undefined,
      { Authorization: "Bearer token-abc" },
      undefined,
    );
  });

  it("throws on doQuery when request returns error", async () => {
    makeRequestMock.mockResolvedValue({
      data: null,
      status: 500,
      error: { status: 500, message: "Boom" },
    });

    const client = new APIClient("https://api.test");

    await expect(client.doQuery("/users")).rejects.toEqual({
      status: 500,
      message: "Boom",
    });
  });

  it("refreshes access token before secured request when expired", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );
    localStorage.setItem("user_remember", "true");

    makeRequestMock
      .mockResolvedValueOnce({
        data: {
          id: 1,
          username: "sito",
          email: "sito@mail.com",
          token: "new-access-token",
          refreshToken: "refresh-token-2",
          accessTokenExpiresAt: "2035-01-01T00:00:00.000Z",
        },
        status: 200,
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        error: null,
      });

    const client = new APIClient("https://api.test");
    const result = await client.doQuery<{ ok: boolean }>("/users");

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      1,
      "https://api.test/auth/refresh",
      Methods.POST,
      { refreshToken: "refresh-token-1" },
      undefined,
      expect.any(Function),
    );
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      2,
      "https://api.test/users",
      Methods.GET,
      undefined,
      { Authorization: "Bearer new-access-token" },
      undefined,
    );
    expect(localStorage.getItem("user")).toBe("new-access-token");
    expect(localStorage.getItem("user_refreshToken")).toBe("refresh-token-2");
    expect(localStorage.getItem("user_accessTokenExpiresAt")).toBe(
      "2035-01-01T00:00:00.000Z",
    );
  });

  it("refreshes against an absolute refreshEndpoint on another server", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );
    localStorage.setItem("user_remember", "true");

    makeRequestMock
      .mockResolvedValueOnce({
        data: {
          id: 1,
          username: "sito",
          email: "sito@mail.com",
          token: "new-access-token",
          refreshToken: "refresh-token-2",
          accessTokenExpiresAt: "2035-01-01T00:00:00.000Z",
        },
        status: 200,
        error: null,
      })
      .mockResolvedValueOnce({ data: { ok: true }, status: 200, error: null });

    const client = new APIClient("https://api.test", "user", true, undefined, {
      refreshEndpoint: "https://auth.test/auth/refresh",
    });
    const result = await client.doQuery<{ ok: boolean }>("/accounts");

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock.mock.calls[0][0]).toBe(
      "https://auth.test/auth/refresh",
    );
    expect(makeRequestMock.mock.calls[1][0]).toBe("https://api.test/accounts");
  });

  it("shares one refresh between clients on different base URLs with the same auth server", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );
    localStorage.setItem("user_remember", "true");

    let resolveRefresh: (value: HttpResponse) => void = () => {};
    const refreshPromise = new Promise<HttpResponse>((resolve) => {
      resolveRefresh = resolve;
    });
    makeRequestMock.mockImplementation(async (url: string) => {
      if (url.includes("auth/refresh")) return await refreshPromise;
      return { data: { ok: true }, status: 200, error: null };
    });

    const authConfig = { refreshEndpoint: "https://auth.test/auth/refresh" };
    const walletClient = new APIClient(
      "https://api.test",
      "user",
      true,
      undefined,
      authConfig,
    );
    // Session client living on the auth server itself, relative endpoint.
    const sessionClient = new APIClient("https://auth.test", "user", true);

    const first = walletClient.doQuery("/accounts");
    const second = sessionClient.doQuery("/auth/session");
    resolveRefresh({
      data: {
        id: 1,
        username: "sito",
        email: "sito@mail.com",
        token: "new-access-token",
        refreshToken: "refresh-token-2",
        accessTokenExpiresAt: "2035-01-01T00:00:00.000Z",
      },
      status: 200,
      error: null,
    });
    await Promise.all([first, second]);

    const refreshCalls = makeRequestMock.mock.calls.filter(([url]) =>
      url.includes("auth/refresh"),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it("refreshes access token when a non-secured client opts into access-token mode", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );

    makeRequestMock
      .mockResolvedValueOnce({
        data: {
          id: 1,
          username: "sito",
          email: "sito@mail.com",
          token: "new-access-token",
          refreshToken: "refresh-token-2",
          accessTokenExpiresAt: "2035-01-01T00:00:00.000Z",
        },
        status: 200,
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        error: null,
      });

    const client = new APIClient("https://api.test", "user", false);
    const result = await client.doQuery<{ ok: boolean }>(
      "/session",
      Methods.GET,
      undefined,
      { authMode: "access-token" },
    );

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      1,
      "https://api.test/auth/refresh",
      Methods.POST,
      { refreshToken: "refresh-token-1" },
      undefined,
      expect.any(Function),
    );
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      2,
      "https://api.test/session",
      Methods.GET,
      undefined,
      { Authorization: "Bearer new-access-token" },
      undefined,
    );
  });

  it("keeps existing refresh token when refresh response omits it", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );

    makeRequestMock
      .mockResolvedValueOnce({
        data: {
          id: 1,
          username: "sito",
          email: "sito@mail.com",
          token: "new-access-token",
          accessTokenExpiresAt: "2035-01-01T00:00:00.000Z",
        },
        status: 200,
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        error: null,
      });

    const client = new APIClient("https://api.test");
    const result = await client.doQuery<{ ok: boolean }>("/users");

    expect(result).toEqual({ ok: true });
    expect(localStorage.getItem("user")).toBe("new-access-token");
    expect(localStorage.getItem("user_refreshToken")).toBe("refresh-token-1");
    expect(localStorage.getItem("user_accessTokenExpiresAt")).toBe(
      "2035-01-01T00:00:00.000Z",
    );
  });

  it("retries once after 401 by refreshing token", async () => {
    localStorage.setItem("user", "stale-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2035-01-01T00:00:00.000Z",
    );

    makeRequestMock
      .mockResolvedValueOnce({
        data: null,
        status: 401,
        error: { status: 401, message: "Unauthorized" },
      })
      .mockResolvedValueOnce({
        data: {
          id: 1,
          username: "sito",
          email: "sito@mail.com",
          token: "fresh-access-token",
          refreshToken: "refresh-token-2",
          accessTokenExpiresAt: "2036-01-01T00:00:00.000Z",
        },
        status: 200,
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        error: null,
      });

    const client = new APIClient("https://api.test");
    const result = await client.doQuery<{ ok: boolean }>("/users");

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      1,
      "https://api.test/users",
      Methods.GET,
      undefined,
      { Authorization: "Bearer stale-access-token" },
      undefined,
    );
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      2,
      "https://api.test/auth/refresh",
      Methods.POST,
      { refreshToken: "refresh-token-1" },
      undefined,
      expect.any(Function),
    );
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      3,
      "https://api.test/users",
      Methods.GET,
      undefined,
      { Authorization: "Bearer fresh-access-token" },
      undefined,
    );
  });

  it("uses a single refresh request for concurrent calls", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );

    let releaseRefresh!: (value: HttpResponse) => void;
    const refreshPromise = new Promise<HttpResponse>((resolve) => {
      releaseRefresh = resolve;
    });

    makeRequestMock.mockImplementation(async (url) => {
      if (url.includes("auth/refresh")) return await refreshPromise;
      return {
        data: { ok: true },
        status: 200,
        error: null,
      };
    });

    const client = new APIClient("https://api.test");
    const first = client.doQuery<{ ok: boolean }>("/users");
    const second = client.doQuery<{ ok: boolean }>("/projects");

    await Promise.resolve();
    const refreshCallsWhilePending = makeRequestMock.mock.calls.filter(
      ([url]) => url.includes("auth/refresh"),
    );
    expect(refreshCallsWhilePending).toHaveLength(1);

    releaseRefresh({
      data: {
        id: 1,
        username: "sito",
        email: "sito@mail.com",
        token: "fresh-access-token",
        refreshToken: "refresh-token-2",
        accessTokenExpiresAt: "2035-01-01T00:00:00.000Z",
      },
      status: 200,
      error: null,
    });

    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult).toEqual({ ok: true });
    expect(secondResult).toEqual({ ok: true });

    const refreshCalls = makeRequestMock.mock.calls.filter(([url]) =>
      url.includes("auth/refresh"),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it("clears local session when refresh fails definitively", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );
    localStorage.setItem("user_remember", "true");

    makeRequestMock.mockResolvedValue({
      data: null,
      status: 401,
      error: { status: 401, message: "Invalid refresh token" },
    });

    const client = new APIClient("https://api.test");

    await expect(client.doQuery("/users")).rejects.toEqual({
      status: 401,
      message: "Invalid refresh token",
    });
    expect(localStorage.getItem("user")).toBeNull();
    expect(localStorage.getItem("user_refreshToken")).toBeNull();
    expect(localStorage.getItem("user_accessTokenExpiresAt")).toBeNull();
    expect(localStorage.getItem("user_remember")).toBeNull();
  });

  it("adopts a refresh token rotated by another tab instead of clearing", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );
    localStorage.setItem("user_remember", "true");

    makeRequestMock
      .mockImplementationOnce(async () => {
        // Another tab refreshed first: the server revoked refresh-token-1.
        otherTabRotatesSession(
          "other-tab-access-token",
          "refresh-token-2",
          "2035-01-01T00:00:00.000Z",
        );
        return {
          data: null,
          status: 401,
          error: { status: 401, message: "Invalid refresh token" },
        };
      })
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        error: null,
      });

    const client = new APIClient("https://api.test");
    const result = await client.doQuery<{ ok: boolean }>("/users");

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      2,
      "https://api.test/users",
      Methods.GET,
      undefined,
      { Authorization: "Bearer other-tab-access-token" },
      undefined,
    );
    expect(client.session.getTokens()).toMatchObject({
      refreshToken: "refresh-token-2",
      remember: true,
    });
  });

  it("trusts the JWT exp over an accessTokenExpiresAt without offset", async () => {
    // Valid for 10 more minutes, while the offset-less date reads as past.
    localStorage.setItem("user", jwtWithExp(Date.now() + 10 * 60_000));
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem("user_accessTokenExpiresAt", "2000-01-01T00:00:00");

    makeRequestMock.mockResolvedValue({
      data: { ok: true },
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test");
    await client.doQuery("/users");

    expect(makeRequestMock).toHaveBeenCalledOnce();
    expect(makeRequestMock).toHaveBeenCalledWith(
      "https://api.test/users",
      Methods.GET,
      undefined,
      expect.anything(),
      undefined,
    );
  });

  it("refreshes when the JWT exp has passed even if accessTokenExpiresAt has not", async () => {
    localStorage.setItem("user", jwtWithExp(Date.now() - 60_000));
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem("user_accessTokenExpiresAt", "2035-01-01T00:00:00");

    makeRequestMock
      .mockResolvedValueOnce({
        data: {
          id: 1,
          username: "sito",
          email: "sito@mail.com",
          token: "new-access-token",
          refreshToken: "refresh-token-2",
        },
        status: 200,
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        error: null,
      });

    const client = new APIClient("https://api.test");
    await client.doQuery("/users");

    expect(makeRequestMock).toHaveBeenNthCalledWith(
      1,
      "https://api.test/auth/refresh",
      Methods.POST,
      { refreshToken: "refresh-token-1" },
      undefined,
      expect.any(Function),
    );
  });

  it("preserves local session when refresh fails transiently", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );
    localStorage.setItem("user_remember", "true");

    makeRequestMock.mockResolvedValue({
      data: null,
      status: 503,
      error: { status: 503, message: "Service unavailable" },
    });

    const client = new APIClient("https://api.test", "user", true, undefined, {
      refreshRetryDelayMs: 0,
      refreshMaxRetries: 2,
      refreshRetryCooldownMs: 0,
    });

    await expect(client.doQuery("/users")).rejects.toEqual({
      status: 503,
      message: "Service unavailable",
    });
    expect(localStorage.getItem("user")).toBe("expired-access-token");
    expect(localStorage.getItem("user_refreshToken")).toBe("refresh-token-1");
    expect(localStorage.getItem("user_accessTokenExpiresAt")).toBe(
      "2000-01-01T00:00:00.000Z",
    );
    expect(localStorage.getItem("user_remember")).toBe("true");

    const refreshCalls = makeRequestMock.mock.calls.filter(([url]) =>
      url.includes("auth/refresh"),
    );
    expect(refreshCalls).toHaveLength(3);
  });

  it("uses the current token when pre-refresh fails transiently but token is still valid", async () => {
    const futureExpiry = new Date(Date.now() + 1000).toISOString();
    localStorage.setItem("user", "still-valid-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem("user_accessTokenExpiresAt", futureExpiry);

    makeRequestMock
      .mockResolvedValueOnce({
        data: null,
        status: 503,
        error: { status: 503, message: "Service unavailable" },
      })
      .mockResolvedValueOnce({
        data: { ok: true },
        status: 200,
        error: null,
      });

    const client = new APIClient("https://api.test", "user", true, undefined, {
      refreshRetryDelayMs: 0,
      refreshMaxRetries: 0,
      refreshRetryCooldownMs: 0,
      refreshExpirySkewMs: 5000,
    });

    const result = await client.doQuery<{ ok: boolean }>("/users");

    expect(result).toEqual({ ok: true });
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      1,
      "https://api.test/auth/refresh",
      Methods.POST,
      { refreshToken: "refresh-token-1" },
      undefined,
      expect.any(Function),
    );
    expect(makeRequestMock).toHaveBeenNthCalledWith(
      2,
      "https://api.test/users",
      Methods.GET,
      undefined,
      { Authorization: "Bearer still-valid-token" },
      undefined,
    );
  });

  it("enters cooldown after a transient refresh failure", async () => {
    localStorage.setItem("user", "expired-access-token");
    localStorage.setItem("user_refreshToken", "refresh-token-1");
    localStorage.setItem(
      "user_accessTokenExpiresAt",
      "2000-01-01T00:00:00.000Z",
    );

    makeRequestMock.mockResolvedValue({
      data: null,
      status: 503,
      error: { status: 503, message: "Service unavailable" },
    });

    const client = new APIClient("https://api.test", "user", true, undefined, {
      refreshRetryDelayMs: 0,
      refreshMaxRetries: 0,
      refreshRetryCooldownMs: 60000,
    });

    await expect(client.doQuery("/users")).rejects.toEqual({
      status: 503,
      message: "Service unavailable",
    });
    await expect(client.doQuery("/users")).rejects.toEqual({
      status: 503,
      message: "Service unavailable",
    });

    const refreshCalls = makeRequestMock.mock.calls.filter(([url]) =>
      url.includes("auth/refresh"),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it("builds query URL in get and returns query result", async () => {
    localStorage.setItem("user", "token-xyz");
    makeRequestMock.mockResolvedValue({
      data: {
        sort: "id",
        order: "asc",
        currentPage: 1,
        pageSize: 10,
        totalElements: 1,
        totalPages: 1,
        items: [
          {
            id: 1,
            name: "Sito",
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
      },
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test");
    const result = await client.get<UserDto, UserFilterDto>(
      "/users",
      {
        sortingBy: "id",
        sortingOrder: "ASC" as any,
        currentPage: 1,
        pageSize: 10,
      },
      { status: "active", softDeleteScope: "ACTIVE" },
    );

    const [url, method] = makeRequestMock.mock.calls[0] as [string, Methods];
    expect(url).toContain("/users?");
    expect(url).toContain("sort=id");
    expect(url).toContain("order=ASC");
    expect(url).toContain("page=1");
    expect(url).toContain("pageSize=10");
    expect(url).toContain("softDeleteScope=ACTIVE");
    expect(url).toContain("filters=status==active");
    expect(method).toBe(Methods.GET);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.id).toBe(1);
  });

  it("throws fallback error in get when response status is not successful", async () => {
    makeRequestMock.mockResolvedValue({
      data: null,
      status: 500,
      error: null,
    });

    const client = new APIClient("https://api.test");

    await expect(client.get<UserDto, UserFilterDto>("/users")).rejects.toEqual({
      status: 500,
      message: "500",
    });
  });

  it("throws post fallback error when response data is missing", async () => {
    makeRequestMock.mockResolvedValue({
      data: null,
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test");

    await expect(client.post("/users", { name: "Sito" })).rejects.toEqual({
      status: 200,
      message: "Unknown error",
    });
  });

  it("does not throw delete when backend returns 0", async () => {
    makeRequestMock.mockResolvedValue({
      data: 0,
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test");
    await expect(client.delete("/users", [1])).resolves.toBe(0);
  });

  it("does not throw patch when backend returns false", async () => {
    makeRequestMock.mockResolvedValue({
      data: false,
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test");
    await expect(
      client.patch<boolean, { active: boolean }>("/users/1", { active: false }),
    ).resolves.toBe(false);
  });

  it("does not throw post when backend returns empty string", async () => {
    makeRequestMock.mockResolvedValue({
      data: "",
      status: 200,
      error: null,
    });

    const client = new APIClient("https://api.test");
    await expect(
      client.post<string, { name: string }>("/users", { name: "Sito" }),
    ).resolves.toBe("");
  });

  // Production timeline (wallet, idle tab): a custom client passes
  // `defaultTokenAcquirer()` as request config, capturing the expired bearer
  // before the refresh. The request and its 401 retry both went out with it.
  describe("caller-captured bearer (session expired while idle)", () => {
    const refreshedSession = (token: string, refreshToken: string) => ({
      data: {
        id: 1,
        username: "sito",
        email: "sito@mail.com",
        token,
        refreshToken,
        accessTokenExpiresAt: "2035-01-01T00:00:00.000Z",
      },
      status: 200,
      error: null,
    });

    const unauthorized = {
      data: null,
      status: 401,
      error: { status: 401, message: "Unauthorized" },
    };

    const authorizationOf = (url: string) =>
      makeRequestMock.mock.calls
        .filter(([calledUrl]) => calledUrl === url)
        .map(([, , , config]) => config);

    it("refreshes before sending and replaces the captured expired bearer", async () => {
      const expiredToken = jwtWithExp(Date.now() - 60_000);
      localStorage.setItem("user", expiredToken);
      localStorage.setItem("user_refreshToken", "refresh-token-1");

      makeRequestMock
        .mockResolvedValueOnce(
          refreshedSession("fresh-access-token", "refresh-token-2"),
        )
        .mockResolvedValueOnce({ data: null, status: 204, error: null });

      const client = new APIClient("https://api.test");
      const captured = client.defaultTokenAcquirer();
      await client.doQuery("/api-keys/1", Methods.DELETE, undefined, captured);

      expect(makeRequestMock).toHaveBeenCalledTimes(2);
      expect(makeRequestMock).toHaveBeenNthCalledWith(
        1,
        "https://api.test/auth/refresh",
        Methods.POST,
        { refreshToken: "refresh-token-1" },
        undefined,
        expect.any(Function),
      );
      expect(makeRequestMock).toHaveBeenNthCalledWith(
        2,
        "https://api.test/api-keys/1",
        Methods.DELETE,
        undefined,
        { Authorization: "Bearer fresh-access-token" },
        undefined,
      );
    });

    it("on 401 awaits the refresh and retries once with the new token", async () => {
      // exp still in the future locally (clock skew / early revocation).
      const rejectedToken = jwtWithExp(Date.now() + 10 * 60_000);
      localStorage.setItem("user", rejectedToken);
      localStorage.setItem("user_refreshToken", "refresh-token-1");

      makeRequestMock
        .mockResolvedValueOnce(unauthorized)
        .mockResolvedValueOnce(
          refreshedSession("fresh-access-token", "refresh-token-2"),
        )
        .mockResolvedValueOnce({ data: null, status: 204, error: null });

      const client = new APIClient("https://api.test");
      await client.doQuery(
        "/api-keys/1",
        Methods.DELETE,
        undefined,
        client.defaultTokenAcquirer(),
      );

      expect(makeRequestMock).toHaveBeenCalledTimes(3);
      expect(authorizationOf("https://api.test/api-keys/1")).toEqual([
        { Authorization: `Bearer ${rejectedToken}` },
        { Authorization: "Bearer fresh-access-token" },
      ]);
    });

    it("shares one refresh between concurrent 401s and retries each with the new token", async () => {
      const rejectedToken = jwtWithExp(Date.now() + 10 * 60_000);
      localStorage.setItem("user", rejectedToken);
      localStorage.setItem("user_refreshToken", "refresh-token-1");

      let releaseRefresh!: (value: HttpResponse) => void;
      const refreshResponse = new Promise<HttpResponse>((resolve) => {
        releaseRefresh = resolve;
      });

      makeRequestMock.mockImplementation(
        async (url, _method, _body, config) => {
          if (url.includes("auth/refresh")) return await refreshResponse;
          const authorization = (config as Record<string, string>)
            .Authorization;
          return authorization === "Bearer fresh-access-token"
            ? { data: { ok: true }, status: 200, error: null }
            : unauthorized;
        },
      );

      const client = new APIClient("https://api.test");
      const other = new APIClient("https://api.test");
      const first = client.doQuery<{ ok: boolean }>(
        "/api-keys",
        Methods.GET,
        undefined,
        client.defaultTokenAcquirer(),
      );
      const second = other.doQuery<{ ok: boolean }>("/profiles/me");

      await vi.waitFor(() => {
        expect(
          makeRequestMock.mock.calls.filter(([url]) =>
            url.includes("auth/refresh"),
          ),
        ).toHaveLength(1);
      });
      releaseRefresh(refreshedSession("fresh-access-token", "refresh-token-2"));

      await expect(Promise.all([first, second])).resolves.toEqual([
        { ok: true },
        { ok: true },
      ]);
      expect(
        makeRequestMock.mock.calls.filter(([url]) =>
          url.includes("auth/refresh"),
        ),
      ).toHaveLength(1);
      expect(authorizationOf("https://api.test/api-keys")).toEqual([
        { Authorization: `Bearer ${rejectedToken}` },
        { Authorization: "Bearer fresh-access-token" },
      ]);
    });

    it("retries with a token refreshed while the request was in flight without refreshing again", async () => {
      localStorage.setItem("user", "old-access-token");
      localStorage.setItem("user_refreshToken", "refresh-token-1");

      makeRequestMock
        .mockImplementationOnce(async () => {
          // A concurrent request finished its refresh meanwhile.
          otherTabRotatesSession("fresh-access-token", "refresh-token-2");
          return unauthorized;
        })
        .mockResolvedValueOnce({
          data: { ok: true },
          status: 200,
          error: null,
        });

      const client = new APIClient("https://api.test");
      await expect(client.doQuery("/users")).resolves.toEqual({ ok: true });

      expect(makeRequestMock).toHaveBeenCalledTimes(2);
      expect(authorizationOf("https://api.test/users")).toEqual([
        { Authorization: "Bearer old-access-token" },
        { Authorization: "Bearer fresh-access-token" },
      ]);
    });

    it("clears the session and surfaces the 401 when the refresh token is invalid", async () => {
      localStorage.setItem("user", "rejected-access-token");
      localStorage.setItem("user_refreshToken", "refresh-token-1");
      localStorage.setItem("user_remember", "true");

      makeRequestMock
        .mockResolvedValueOnce(unauthorized)
        .mockResolvedValueOnce({
          data: null,
          status: 401,
          error: { status: 401, message: "Invalid refresh token" },
        });

      const client = new APIClient("https://api.test");
      await expect(
        client.doQuery(
          "/api-keys/1",
          Methods.DELETE,
          undefined,
          client.defaultTokenAcquirer(),
        ),
      ).rejects.toEqual({ status: 401, message: "Unauthorized" });

      expect(makeRequestMock).toHaveBeenCalledTimes(2);
      expect(localStorage.getItem("user")).toBeNull();
      expect(localStorage.getItem("user_refreshToken")).toBeNull();
      expect(localStorage.getItem("user_remember")).toBeNull();
    });

    it("keeps a caller-supplied non-bearer Authorization header", async () => {
      localStorage.setItem("user", "session-token");
      makeRequestMock.mockResolvedValue({
        data: { ok: true },
        status: 200,
        error: null,
      });

      const client = new APIClient("https://api.test");
      await client.doQuery("/legacy", Methods.GET, undefined, {
        Authorization: "Basic abc",
      });

      expect(makeRequestMock).toHaveBeenCalledWith(
        "https://api.test/legacy",
        Methods.GET,
        undefined,
        { Authorization: "Basic abc" },
        undefined,
      );
    });

    it("keeps a caller-supplied bearer when the request opts out of access-token auth", async () => {
      localStorage.setItem("user", "session-token");
      makeRequestMock.mockResolvedValue({
        data: { ok: true },
        status: 200,
        error: null,
      });

      const client = new APIClient("https://api.test");
      await client.doQuery("/logout", Methods.POST, undefined, {
        authMode: "none",
        requestConfig: { Authorization: "Bearer explicit-token" },
      });

      expect(makeRequestMock).toHaveBeenCalledWith(
        "https://api.test/logout",
        Methods.POST,
        undefined,
        { Authorization: "Bearer explicit-token" },
        undefined,
      );
    });
  });
});
