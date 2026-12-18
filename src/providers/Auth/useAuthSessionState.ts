import { useCallback, useState } from "react";
import type { SessionManager } from "@sito/app-core";

import { toSessionTokens } from "@/lib/api/session";
import {
  fromLocal,
  removeFromLocal,
  toLocal,
  SessionAccountDto,
  SessionDto,
} from "@/lib";

export interface AuthSessionStateKeys {
  guestMode?: string;
  user?: string;
  remember?: string;
  refreshTokenKey?: string;
  accessTokenExpiresAtKey?: string;
  /**
   * REST session owner. When given, the session lives in it (the loose keys
   * are only mirrored by the clients); otherwise the loose keys are the
   * source of truth (Supabase).
   */
  session?: SessionManager;
}

export interface ResolvedAuthSessionStateKeys {
  guestMode: string;
  user: string;
  remember: string;
  refreshTokenKey: string;
  accessTokenExpiresAtKey: string;
}

export interface AuthSessionState {
  account: SessionAccountDto;
  setAccount: (next: SessionAccountDto) => void;
  storageKeys: ResolvedAuthSessionStateKeys;
  clearStoredSession: () => void;
  isInGuestMode: () => boolean;
  setGuestMode: (value: boolean) => void;
  logUser: (data: SessionDto, rememberMe?: boolean) => void;
}

/**
 * Shared session-state hook for `AuthProvider` and `SupabaseAuthProvider`.
 * Centralizes localStorage key resolution + identical `account` / `logUser` /
 * guest-mode behavior. Each provider supplies its own `logoutUser` /
 * `logUserFromLocal` because the backend call differs.
 */
export const useAuthSessionState = (
  keys: AuthSessionStateKeys = {},
): AuthSessionState => {
  const {
    guestMode = "guest_mode",
    user = "user",
    remember = "remember",
    refreshTokenKey = "refreshToken",
    accessTokenExpiresAtKey = "accessTokenExpiresAt",
    session,
  } = keys;

  const [account, setAccount] = useState<SessionAccountDto>({});

  const clearStoredSession = useCallback(() => {
    session?.clear();
    // Also the pre-1.1.0 keys, whether or not they are still mirrored
    removeFromLocal(user);
    removeFromLocal(remember);
    removeFromLocal(refreshTokenKey);
    removeFromLocal(accessTokenExpiresAtKey);
  }, [accessTokenExpiresAtKey, refreshTokenKey, remember, user]);

  const isInGuestMode = useCallback(() => {
    return !!fromLocal(guestMode, "boolean") && account.token === undefined;
  }, [account.token, guestMode]);

  const setGuestMode = useCallback(
    (value: boolean) => {
      toLocal(guestMode, value);
    },
    [guestMode],
  );

  const logUser = useCallback(
    (data: SessionDto, rememberMe?: boolean) => {
      if (!data) return;

      const storedRemember = session
        ? session.getTokens()?.remember
        : fromLocal(remember, "boolean");
      const resolvedRemember =
        rememberMe ??
        (typeof storedRemember === "boolean" ? storedRemember : false);

      setAccount(data);
      removeFromLocal(guestMode);

      if (session) {
        session.start(toSessionTokens(data, resolvedRemember));
        return;
      }

      toLocal(user, data.token);
      toLocal(remember, resolvedRemember);

      if (typeof data.refreshToken === "string" && data.refreshToken.length)
        toLocal(refreshTokenKey, data.refreshToken);
      else removeFromLocal(refreshTokenKey);

      if (
        typeof data.accessTokenExpiresAt === "string" &&
        data.accessTokenExpiresAt.length
      )
        toLocal(accessTokenExpiresAtKey, data.accessTokenExpiresAt);
      else removeFromLocal(accessTokenExpiresAtKey);
    },
    [
      accessTokenExpiresAtKey,
      guestMode,
      refreshTokenKey,
      remember,
      session,
      user,
    ],
  );

  return {
    account,
    setAccount,
    storageKeys: {
      guestMode,
      user,
      remember,
      refreshTokenKey,
      accessTokenExpiresAtKey,
    },
    clearStoredSession,
    isInGuestMode,
    setGuestMode,
    logUser,
  };
};
