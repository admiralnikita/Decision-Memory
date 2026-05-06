import React, { useEffect, useState } from "react";
import { socialLogin } from "../api/endpoints";
import { getOAuthRedirectUri } from "./oauth";
import "../../decision-memory.css";
import { translateBackendMessage, useI18n } from "../i18n";
import { useAuth } from "./useAuth";
import { navigate } from "../router";
import { storeAuthTokens } from "./session";

export function AuthCallbackPage() {
  const { t } = useI18n();
  const { setAuthLoading } = useAuth();
  const [message, setMessage] = useState(t("auth.callback.progress"));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setAuthLoading(true);
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const provider = sessionStorage.getItem("oauth_provider") as
      | "github"
      | "google"
      | "apple"
      | null;
    const storedState = sessionStorage.getItem("oauth_state");
    const state = params.get("state");
    const errorParam = params.get("error");

    if (errorParam) {
      setError(translateBackendMessage(errorParam, t));
      setMessage(t("auth.callback.failed"));
      setAuthLoading(false);
      return;
    }

    if (!code || !provider) {
      setError(t("auth.callback.missing"));
      setMessage(t("auth.callback.failed"));
      setAuthLoading(false);
      return;
    }

    if (storedState && state && storedState !== state) {
      setError(t("auth.callback.state"));
      setMessage(t("auth.callback.failed"));
      setAuthLoading(false);
      return;
    }

    socialLogin({ provider, code, redirect_uri: getOAuthRedirectUri() })
      .then((response) => {
        const token = response.access ?? response.key ?? "";
        if (!token) {
          throw new Error(t("auth.token.missing"));
        }
        storeAuthTokens(response);
        setAuthLoading(false);
        navigate("/decision-memory", { replace: true });
      })
      .catch((err) => {
        const raw = (err as Error).message || t("auth.social.failed");
        setError(translateBackendMessage(raw, t));
        setMessage(t("auth.callback.failed"));
        setAuthLoading(false);
      });
  }, [t, setAuthLoading]);

  return (
    <div className="dm-auth-shell">
      <div className="dm-auth-card">
        <h2>{message}</h2>
        {error ? <div className="dm-error">{error}</div> : null}
      </div>
    </div>
  );
}
