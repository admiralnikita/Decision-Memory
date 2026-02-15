import React, { useEffect } from "react";
import { useAuth } from "./useAuth";

type ProtectedRouteProps = {
  children: React.ReactNode;
};

function guestAllowed(pathname: string) {
  if (pathname.startsWith("/decision-memory/context/")) {
    return true;
  }
  if (pathname === "/decision-memory" || pathname === "/decision-memory/") {
    return true;
  }
  return false;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { isAuthenticated, isGuest, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (isAuthenticated) return;
    if (isGuest) {
      if (!guestAllowed(window.location.pathname)) {
        window.location.href = "/decision-memory";
      }
      return;
    }
    window.location.href = "/decision-memory/login";
  }, [isAuthenticated, isGuest, loading]);

  return <>{children}</>;
}
