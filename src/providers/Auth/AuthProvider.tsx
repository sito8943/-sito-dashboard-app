import { useCallback, useMemo } from "react";

// type
import { AuthProviderPropTypes } from "./types";
import { AuthContext } from "./authContext";
import { useAuthSessionState } from "./useAuthSessionState";

// hooks
import { useManager } from "@/providers/useManager";

// lib
import { fromLocal } from "@/lib";
import { isDefinitiveAuthSessionError } from "@/lib/api/authSessionError";

/**
 * Auth Provider
 * @param props - provider props
 * @returns  React component
 */
const AuthProvider = (props: AuthProviderPropTypes) => {
  const {
    children,
    guestMode = "guest_mode",
    user = "user",
    remember,
    refreshTokenKey,
    accessTokenExpiresAtKey,
  } = props;

  const resolvedRemember = remember ?? `${user}_remember`;
  const resolvedRefreshTokenKey = refreshTokenKey ?? `${user}_refreshToken`;
  const resolvedAccessTokenExpiresAtKey =
    accessTokenExpiresAtKey ?? `${user}_accessTokenExpiresAt`;

  const manager = useManager();
  const session = manager.Auth.session;

  const {
    account,
    setAccount,
    clearStoredSession,
    isInGuestMode,
    setGuestMode,
    logUser,
  } = useAuthSessionState({
    guestMode,
    user,
    remember: resolvedRemember,
    refreshTokenKey: resolvedRefreshTokenKey,
    accessTokenExpiresAtKey: resolvedAccessTokenExpiresAtKey,
    session,
  });

  const logoutUser = useCallback(async () => {
    const stored = session?.getTokens();
    const accessToken = stored?.accessToken ?? fromLocal(user) ?? account.token;
    const refreshToken =
      stored?.refreshToken ??
      fromLocal(resolvedRefreshTokenKey) ??
      (typeof account.refreshToken === "string"
        ? account.refreshToken
        : undefined);

    try {
      await manager.Auth.logout({
        accessToken,
        refreshToken,
      });
    } catch (err) {
      console.error(err);
    }
    setAccount({});
    clearStoredSession();
  }, [
    account.refreshToken,
    account.token,
    clearStoredSession,
    manager.Auth,
    resolvedRefreshTokenKey,
    session,
    setAccount,
    user,
  ]);

  const logUserFromLocal = useCallback(async () => {
    try {
      const authDto = await manager.Auth.getSession();
      // A session check may not return the refresh token: keep the stored
      // one, or logUser would drop it and end a remembered session.
      const storedRefreshToken =
        session?.getTokens()?.refreshToken ??
        fromLocal(resolvedRefreshTokenKey);
      logUser(
        !authDto.refreshToken &&
          typeof storedRefreshToken === "string" &&
          storedRefreshToken.length
          ? { ...authDto, refreshToken: storedRefreshToken }
          : authDto,
      );
    } catch (err) {
      console.error(err);
      if (isDefinitiveAuthSessionError(err)) await logoutUser();
    }
  }, [logUser, logoutUser, manager.Auth, resolvedRefreshTokenKey, session]);

  const value = useMemo(() => {
    return {
      account,
      logUser,
      logoutUser,
      logUserFromLocal,
      isInGuestMode,
      setGuestMode,
    };
  }, [
    account,
    logUser,
    logoutUser,
    logUserFromLocal,
    isInGuestMode,
    setGuestMode,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export { AuthProvider };
