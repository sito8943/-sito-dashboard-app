import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "@/providers/Auth/AuthProvider";
import { useAuth } from "@/providers/Auth/useAuth";
import { RestSessionAuthClient } from "@/lib/api/AuthClient";
import { resetSharedSessions } from "@/lib/api/session/sharedSession";

import type { SessionDto } from "@/lib";

const authClient = vi.hoisted(() => ({
  current: undefined as unknown as RestSessionAuthClient,
}));

vi.mock("@/providers/useManager", () => ({
  useManager: () => ({ Auth: authClient.current }),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthProvider>{children}</AuthProvider>
);

const session: SessionDto = {
  id: 1,
  username: "sito",
  email: "sito@mail.com",
  token: "jwt-token",
  refreshToken: "refresh-token",
  accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
};

const legacyKeys = [
  "user",
  "user_remember",
  "user_refreshToken",
  "user_accessTokenExpiresAt",
];

describe("AuthProvider on the shared SessionManager", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    resetSharedSessions();
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    authClient.current = new RestSessionAuthClient("https://api.test", "user");
  });

  afterEach(() => {
    resetSharedSessions();
    vi.unstubAllGlobals();
  });

  it("logUser stores the session in the SessionManager and mirrors the legacy keys", () => {
    const { result } = renderHook(() => useAuth(), { wrapper });

    act(() => result.current.logUser(session, true));

    expect(result.current.account).toEqual(session);
    expect(authClient.current.session.getTokens()).toEqual({
      accessToken: "jwt-token",
      refreshToken: "refresh-token",
      accessTokenExpiresAt: Date.parse("2030-01-01T00:00:00.000Z"),
      remember: true,
    });
    expect(localStorage.getItem("user")).toBe("jwt-token");
    expect(localStorage.getItem("user_refreshToken")).toBe("refresh-token");
    expect(localStorage.getItem("user_remember")).toBe("true");
  });

  it("logoutUser clears the new and the legacy keys and signs out on the server", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => result.current.logUser(session, true));
    expect(localStorage.getItem("user:session")).not.toBeNull();

    await act(async () => result.current.logoutUser());

    expect(localStorage.getItem("user:session")).toBeNull();
    legacyKeys.forEach((key) => expect(localStorage.getItem(key)).toBeNull());
    expect(authClient.current.session.hasSession()).toBe(false);
    expect(result.current.account).toEqual({});

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.test/auth/sign-out");
    expect(init.headers).toMatchObject({ Authorization: "Bearer jwt-token" });
    expect(JSON.parse(init.body as string)).toEqual({
      refreshToken: "refresh-token",
    });
  });

  it("logoutUser removes legacy keys even when the session is already empty", async () => {
    legacyKeys.forEach((key) => localStorage.setItem(key, "x"));
    authClient.current.session.clear();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(async () => result.current.logoutUser());

    legacyKeys.forEach((key) => expect(localStorage.getItem(key)).toBeNull());
  });

  it("keeps the remember flag chosen at sign-in when logUser is called again", () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => result.current.logUser(session, true));

    act(() => result.current.logUser({ ...session, token: "next" }));

    expect(authClient.current.session.getTokens()?.remember).toBe(true);
  });

  it("logUserFromLocal keeps the stored refresh token when /auth/session returns none", async () => {
    const { result } = renderHook(() => useAuth(), { wrapper });
    act(() => result.current.logUser(session, true));
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ...session, refreshToken: undefined }), {
        status: 200,
      }),
    );

    await act(async () => result.current.logUserFromLocal());

    expect(authClient.current.session.getTokens()?.refreshToken).toBe(
      "refresh-token",
    );
  });
});
