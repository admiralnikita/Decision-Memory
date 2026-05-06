import React, { useState } from "react";
import { socialLogin } from "../api/endpoints";
import { startOAuth } from "./oauth";
import { translateBackendMessage, useI18n } from "../i18n";
import { useAuth } from "./useAuth";
import { storeAuthTokens } from "./session";

type SocialLoginButtonsProps = {
  tokens?: Partial<Record<"github" | "google" | "apple", string>>;
  onSuccess?: (token: string) => void;
  suppressErrors?: boolean;
};

export function SocialLoginButtons({ tokens, onSuccess, suppressErrors }: SocialLoginButtonsProps) {
  const { t } = useI18n();
  const { setAuthLoading } = useAuth();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function extractErrorMessage(raw: string) {
    const cleaned = raw.replace(/^HTTP\s\d+:\s*/, "");
    if (cleaned.toLowerCase().includes("client id is not configured")) {
      return t("auth.oauth.missing_config");
    }
    try {
      const payload = JSON.parse(cleaned);
      return payload?.error || payload?.detail || payload?.non_field_errors?.[0] || cleaned;
    } catch (parseError) {
      return cleaned;
    }
  }

  async function handleLogin(provider: "github" | "google" | "apple") {
    const token = tokens?.[provider];
    if (!token) {
      setAuthLoading(true);
      setError(null);
      try {
        startOAuth(provider);
      } catch (err) {
        setAuthLoading(false);
        setError((err as Error).message || t("auth.oauth.start"));
      }
      return;
    }
    setLoading(provider);
    setError(null);
    try {
      const response = await socialLogin({
        provider,
        code: token,
        redirect_uri: window.location.origin + "/auth/callback"
      });
      const accessToken = response.access ?? response.key ?? "";
      if (!accessToken) {
        throw new Error(t("auth.token.missing"));
      }
      storeAuthTokens(response);
      onSuccess?.(accessToken);
    } catch (err) {
      const raw = extractErrorMessage((err as Error).message || t("auth.social.failed"));
      setError(translateBackendMessage(raw, t));
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="dm-auth-social">
      {error && !suppressErrors ? <div className="dm-error">{error}</div> : null}
      <button
        className="dm-secondary-button"
        type="button"
        onClick={() => handleLogin("github")}
        disabled={!!loading}
      >
        {loading === "github" ? t("auth.signing") : t("auth.github")}
      </button>
      <button
        className="dm-secondary-button"
        type="button"
        onClick={() => handleLogin("google")}
        disabled={!!loading}
      >
        {loading === "google" ? t("auth.signing") : t("auth.google")}
      </button>
      <button
        className="dm-secondary-button"
        type="button"
        onClick={() => handleLogin("apple")}
        disabled={!!loading}
      >
        {loading === "apple" ? t("auth.signing") : t("auth.apple")}
      </button>
    </div>
  );
}
