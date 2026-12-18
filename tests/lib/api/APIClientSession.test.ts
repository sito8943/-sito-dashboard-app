import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { APIClient } from "@/lib/api/APIClient";
import { Methods } from "@/lib/api/utils/services";
import { resetSharedSessions } from "@/lib/api/session/sharedSession";

type FetchCall = { url: string; init: RequestInit };

const urlOf = (input: RequestInfo | URL) =>
  typeof input === "string"
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

const jsonBodyOf = (init?: RequestInit): unknown =>
  typeof init?.body === "string" ? JSON.parse(init.body) : undefined;

const refreshedBody = {
  id: 1,
  username: "sito",
  email: "sito@mail.com",
  token: "new-access-token",
  refreshToken: "refresh-token-2",
  accessTokenExpiresAt: "2035-01-01T00:00:00.000Z",
};

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), { status, headers });

describe("APIClient on the shared SessionManager", () => {
  const calls: FetchCall[] = [];
  let respond: (call: FetchCall) => Response | Promise<Response>;

  const refreshCalls = () =>
    calls.filter(({ url }) => url.includes("auth/refresh"));

  beforeEach(() => {
    localStorage.clear();
    resetSharedSessions();
    calls.length = 0;
    respond = () => json({ ok: true });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const call = { url: urlOf(input), init };
        calls.push(call);
        return respond(call);
      }),
    );
  });

  afterEach(() => {
    resetSharedSessions();
    vi.unstubAllGlobals();
  });

  describe("legacy session migration", () => {
    const seedLegacy = (remember = "true") => {
      localStorage.setItem("user", "legacy-access-token");
      localStorage.setItem("user_remember", remember);
      localStorage.setItem("user_refreshToken", "legacy-refresh");
      localStorage.setItem(
        "user_accessTokenExpiresAt",
        "2035-01-01T00:00:00.000Z",
      );
    };

    it("keeps an existing user signed in on first construction", async () => {
      seedLegacy();

      const client = new APIClient("https://api.test");
      await client.doQuery("/users");

      expect(calls[0].init.headers).toMatchObject({
        Authorization: "Bearer legacy-access-token",
      });
      expect(client.session.getTokens()).toEqual({
        accessToken: "legacy-access-token",
        refreshToken: "legacy-refresh",
        accessTokenExpiresAt: Date.parse("2035-01-01T00:00:00.000Z"),
        remember: true,
      });
      expect(localStorage.getItem("user:session")).not.toBeNull();
    });

    it("keeps the legacy keys readable (mirror) after migrating", () => {
      seedLegacy();

      const client = new APIClient("https://api.test");

      expect(client.session.hasSession()).toBe(true);
      expect(localStorage.getItem("user")).toBe("legacy-access-token");
      expect(localStorage.getItem("user_refreshToken")).toBe("legacy-refresh");
      expect(localStorage.getItem("user_remember")).toBe("true");
      expect(localStorage.getItem("user_accessTokenExpiresAt")).toBe(
        "2035-01-01T00:00:00.000Z",
      );
    });

    it("keeps a legacy remember=false session in localStorage and flagged", () => {
      seedLegacy("false");

      const client = new APIClient("https://api.test");

      expect(client.session.getTokens()?.remember).toBe(false);
      expect(localStorage.getItem("user:session")).not.toBeNull();
      expect(sessionStorage.getItem("user:session")).toBeNull();
    });

    it("honors custom legacy key names and a custom session storage key", () => {
      localStorage.setItem("wallet_user", "custom-access");
      localStorage.setItem("wallet_refresh", "custom-refresh");

      const client = new APIClient({
        baseUrl: "https://api.test",
        userKey: "wallet_user",
        authConfig: {
          refreshTokenKey: "wallet_refresh",
          sessionStorageKey: "wallet:session",
        },
      });

      expect(client.session.getTokens()).toMatchObject({
        accessToken: "custom-access",
        refreshToken: "custom-refresh",
      });
      expect(localStorage.getItem("wallet:session")).not.toBeNull();
    });

    it("does nothing when migration is disabled", () => {
      seedLegacy();

      const client = new APIClient({
        baseUrl: "https://api.test",
        authConfig: { migrateLegacySession: false },
      });

      expect(client.session.hasSession()).toBe(false);
    });

    it("does not overwrite an existing session with stale legacy keys", () => {
      const first = new APIClient("https://api.test");
      first.session.start({
        accessToken: "new-token",
        refreshToken: null,
        accessTokenExpiresAt: null,
        remember: true,
      });
      localStorage.setItem("user", "stale-legacy");

      const second = new APIClient("https://api.test");

      expect(second.session).toBe(first.session);
      expect(first.session.getTokens()?.accessToken).toBe("new-token");
    });
  });

  describe("refresh through the SessionManager", () => {
    const expiredSession = () => {
      localStorage.setItem("user", "expired-access-token");
      localStorage.setItem("user_refreshToken", "refresh-token-1");
      localStorage.setItem(
        "user_accessTokenExpiresAt",
        "2000-01-01T00:00:00.000Z",
      );
    };

    it("refreshes with HttpClient and stores the rotated session", async () => {
      expiredSession();
      respond = ({ url }) =>
        url.includes("auth/refresh") ? json(refreshedBody) : json({ ok: true });

      const client = new APIClient("https://api.test");
      await client.doQuery("/users");

      expect(refreshCalls()).toHaveLength(1);
      expect(jsonBodyOf(refreshCalls()[0].init)).toEqual({
        refreshToken: "refresh-token-1",
      });
      expect(calls[1].init.headers).toMatchObject({
        Authorization: "Bearer new-access-token",
      });
      expect(localStorage.getItem("user")).toBe("new-access-token");
      expect(localStorage.getItem("user_refreshToken")).toBe("refresh-token-2");
    });

    it("retries a transient failure with backoff and then succeeds", async () => {
      expiredSession();
      let attempts = 0;
      respond = ({ url }) => {
        if (!url.includes("auth/refresh")) return json({ ok: true });
        attempts += 1;
        return attempts < 3
          ? json({ message: "down" }, 503)
          : json(refreshedBody);
      };

      const client = new APIClient({
        baseUrl: "https://api.test",
        authConfig: { refreshRetryDelayMs: 1 },
      });
      await expect(client.doQuery("/users")).resolves.toEqual({ ok: true });

      expect(refreshCalls()).toHaveLength(3);
    });

    it("enters cooldown after the retries run out and fails fast", async () => {
      expiredSession();
      // Not expired for good: the failed pre-refresh falls through to the request
      localStorage.setItem(
        "user_accessTokenExpiresAt",
        new Date(Date.now() + 2000).toISOString(),
      );
      respond = ({ url }) =>
        url.includes("auth/refresh")
          ? json({ message: "down" }, 503, { "X-Request-Id": "req-503" })
          : json({ message: "nope" }, 401);

      const client = new APIClient({
        baseUrl: "https://api.test",
        authConfig: {
          refreshRetryDelayMs: 1,
          refreshMaxRetries: 1,
          refreshRetryCooldownMs: 60_000,
        },
      });

      await expect(client.doQuery("/users")).rejects.toMatchObject({
        status: 401,
      });
      expect(refreshCalls()).toHaveLength(2);

      await expect(client.doQuery("/users")).rejects.toMatchObject({
        status: 401,
      });
      // Still two refresh calls: the second request hit the cooldown
      expect(refreshCalls()).toHaveLength(2);
      expect(client.session.hasSession()).toBe(true);
    });

    it("shares one refresh between clients on the same storage key", async () => {
      expiredSession();
      respond = async ({ url }) => {
        if (!url.includes("auth/refresh")) return json({ ok: true });
        await new Promise((resolve) => setTimeout(resolve, 10));
        return json(refreshedBody);
      };

      const a = new APIClient("https://api.test");
      const b = new APIClient("https://other-api.test");
      await Promise.all([a.doQuery("/a"), b.doQuery("/b")]);

      expect(refreshCalls()).toHaveLength(1);
      expect(a.session).toBe(b.session);
    });

    it("signs out (new and legacy keys) when the refresh token is rejected", async () => {
      expiredSession();
      localStorage.setItem("user_remember", "true");
      respond = ({ url }) =>
        url.includes("auth/refresh")
          ? json({ message: "Invalid refresh token" }, 401)
          : json({ ok: true });

      const client = new APIClient("https://api.test");
      await expect(client.doQuery("/users")).rejects.toMatchObject({
        status: 401,
        message: "Invalid refresh token",
      });

      expect(client.session.hasSession()).toBe(false);
      [
        "user",
        "user_remember",
        "user_refreshToken",
        "user_accessTokenExpiresAt",
        "user:session",
      ].forEach((key) => expect(localStorage.getItem(key)).toBeNull());
    });
  });

  describe("requestId propagation", () => {
    it("keeps X-Request-Id of a failed refresh on the plain error", async () => {
      localStorage.setItem("user", "expired-access-token");
      localStorage.setItem("user_refreshToken", "refresh-token-1");
      localStorage.setItem(
        "user_accessTokenExpiresAt",
        "2000-01-01T00:00:00.000Z",
      );
      respond = () =>
        json({ message: "Invalid refresh token" }, 401, {
          "X-Request-Id": "req-refresh-1",
        });

      const client = new APIClient("https://api.test");
      const error = await client.doQuery("/users").catch((e: unknown) => e);

      expect(error).toEqual({
        status: 401,
        message: "Invalid refresh token",
        requestId: "req-refresh-1",
      });
      expect(error).not.toBeInstanceOf(Error);
    });

    it("keeps X-Request-Id of a failed request", async () => {
      respond = () =>
        json({ message: "boom" }, 500, { "X-Request-Id": "req-500" });

      const client = new APIClient("https://api.test", "user", false);

      await expect(client.doQuery("/users")).rejects.toEqual({
        status: 500,
        message: "boom",
        requestId: "req-500",
      });
    });

    it("reports a network failure of the refresh as status 500", async () => {
      localStorage.setItem("user", "expired-access-token");
      localStorage.setItem("user_refreshToken", "refresh-token-1");
      localStorage.setItem(
        "user_accessTokenExpiresAt",
        "2000-01-01T00:00:00.000Z",
      );
      respond = () => {
        throw new TypeError("Failed to fetch");
      };

      const client = new APIClient({
        baseUrl: "https://api.test",
        authConfig: { refreshRetryDelayMs: 0, refreshMaxRetries: 0 },
      });

      await expect(client.doQuery("/users")).rejects.toEqual({
        status: 500,
        message: "Failed to fetch",
      });
    });
  });

  describe("cookie mode", () => {
    it("sends credentials and stores no tokens", async () => {
      const client = new APIClient({
        baseUrl: "https://api.test",
        authMode: "cookie",
      });

      await client.doQuery("/session", Methods.GET);

      expect(calls[0].init.credentials).toBe("include");
      expect(calls[0].init.headers).not.toHaveProperty("Authorization");
      expect(refreshCalls()).toHaveLength(0);
      expect(client.session.hasSession()).toBe(false);
      expect(localStorage.length).toBe(0);
    });
  });
});
