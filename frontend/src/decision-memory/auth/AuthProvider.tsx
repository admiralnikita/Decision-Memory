import React, { createContext, useCallback, useEffect, useMemo, useState } from "react";
import { login, socialLogin } from "../api/endpoints";

type AuthState = {
  isAuthenticated: boolean;
  isGuest: boolean;
  isReadOnly: boolean;
  authMode: "authenticated" | "guest" | "unauthenticated";
  loading: boolean;
  authLoading: boolean;
  user: { role?: string } | null;
  login: (credentials: { username: string; password: string }) => Promise<void>;
  logout: () => void;
  enterGuestMode: () => void;
  setUserRole: (role: "viewer" | "editor") => void;
  setAuthLoading: (value: boolean) => void;
  socialLogin: (
    provider: "github" | "google" | "apple",
    payload: { code: string; redirect_uri: string }
  ) => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

const TOKEN_KEY = "access_token";
const ROLE_KEY = "user_role";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authMode, setAuthMode] = useState<"authenticated" | "guest" | "unauthenticated">(
    "unauthenticated"
  );
  const [userRole, setUserRole] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem(TOKEN_KEY);
    const role = localStorage.getItem(ROLE_KEY);
    setAuthMode(token ? "authenticated" : "unauthenticated");
    setUserRole(role);
    setLoading(false);
  }, []);

  const handleLogin = useCallback(async (credentials: { username: string; password: string }) => {
    const response = await login(credentials);
    const token = response.access ?? response.key ?? "";
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
      setAuthMode("authenticated");
    } else {
      throw new Error("Missing access token.");
    }
  }, []);

  const handleSocialLogin = useCallback(
    async (
      provider: "github" | "google" | "apple",
      payload: { code: string; redirect_uri: string }
    ) => {
      const response = await socialLogin({ provider, ...payload });
      const token = response.access ?? response.key ?? "";
      if (token) {
        localStorage.setItem(TOKEN_KEY, token);
        setAuthMode("authenticated");
      } else {
        throw new Error("Missing access token.");
      }
    },
    []
  );

  const enterGuestMode = useCallback(() => {
    setAuthMode("guest");
  }, []);

  const handleLogout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setAuthMode("unauthenticated");
  }, []);

  const value = useMemo(
    () => ({
      isAuthenticated: authMode === "authenticated",
      isGuest: authMode === "guest",
      isReadOnly: userRole === "viewer",
      authMode,
      loading,
      authLoading,
      user: userRole ? { role: userRole } : null,
      login: handleLogin,
      logout: handleLogout,
      enterGuestMode,
      setAuthLoading,
      setUserRole: (role: "viewer" | "editor") => {
        localStorage.setItem(ROLE_KEY, role);
        setUserRole(role);
      },
      socialLogin: handleSocialLogin
    }),
    [
      authMode,
      handleLogin,
      handleLogout,
      handleSocialLogin,
      enterGuestMode,
      loading,
      authLoading,
      userRole
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export { AuthContext };
