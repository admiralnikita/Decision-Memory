import React, { useEffect, useState } from "react";
import { login } from "../api/endpoints";
import { useAuth } from "./useAuth";
import { SocialLoginButtons } from "./SocialLoginButtons";
import "../../decision-memory.css";
import { translateBackendMessage, useI18n } from "../i18n";
import { navigate } from "../router";
import { storeAuthTokens } from "./session";

export function LoginPage() {
  const { enterGuestMode, authLoading } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasOAuthCode = !!new URLSearchParams(window.location.search).get("code");
  const suppressErrors = authLoading || hasOAuthCode;

  useEffect(() => {
    if (suppressErrors) {
      setError(null);
    }
  }, [suppressErrors]);

  function extractErrorMessage(raw: string) {
    const cleaned = raw.replace(/^HTTP\s\d+:\s*/, "");
    try {
      const payload = JSON.parse(cleaned);
      return payload?.error || payload?.detail || payload?.non_field_errors?.[0] || cleaned;
    } catch (parseError) {
      return cleaned;
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await login({ username: email, password });
      const token = response.access ?? response.key ?? "";
      if (!token) {
        throw new Error(t("auth.token.missing"));
      }
      storeAuthTokens(response);
      navigate("/decision-memory", { replace: true });
    } catch (err) {
      const raw = extractErrorMessage((err as Error).message || t("auth.login.failed"));
      setError(translateBackendMessage(raw, t));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="dm-auth-shell">
      <div className="dm-auth-layout">
        <aside className="dm-auth-hero">
          <div className="dm-auth-hero-kicker">{t("app.name")}</div>
          <h1 className="dm-auth-hero-title">{t("login.title")}</h1>
          <p className="dm-auth-hero-subtitle">{t("login.subtitle")}</p>
          <div className="dm-auth-hero-grid">
            <div className="dm-auth-hero-item">
              <strong>{t("login.value.1.title")}</strong>
              <span>{t("login.value.1.desc")}</span>
            </div>
            <div className="dm-auth-hero-item">
              <strong>{t("login.value.2.title")}</strong>
              <span>{t("login.value.2.desc")}</span>
            </div>
            <div className="dm-auth-hero-item">
              <strong>{t("login.value.3.title")}</strong>
              <span>{t("login.value.3.desc")}</span>
            </div>
          </div>
        </aside>

        <div className="dm-auth-card">
          {suppressErrors ? (
            <div className="dm-auth-overlay">
              <div className="dm-muted">{t("auth.signing")}</div>
            </div>
          ) : null}

          <div className="dm-auth-head">
            <h2>{t("login.title")}</h2>
            <p>{t("login.subtitle")}</p>
          </div>
          <form onSubmit={handleSubmit} className="dm-auth-form">
            <label className="dm-auth-label">
              {t("login.email")}
              <input
                className="dm-input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t("login.placeholder.email")}
                required
              />
            </label>
            <label className="dm-auth-label">
              {t("login.password")}
              <input
                className="dm-input"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={t("login.placeholder.password")}
                required
              />
            </label>
            {error && !suppressErrors ? <div className="dm-error">{error}</div> : null}
            <button
              className="dm-primary-button dm-auth-submit"
              type="submit"
              disabled={loading}
              data-loading={loading ? "true" : "false"}
            >
              {loading ? t("auth.signing") : t("login.button")}
            </button>
          </form>
          <div className="dm-auth-aux">
            <button
              className="dm-secondary-button dm-guest-button"
              type="button"
              onClick={() => {
                enterGuestMode();
                navigate("/decision-memory", { replace: true });
              }}
              disabled={loading}
            >
              {t("login.guest")}
            </button>
            <button
              className="dm-secondary-button dm-guest-button"
              type="button"
              onClick={() => {
                navigate("/decision-memory/register");
              }}
              disabled={loading}
            >
              {t("register.title")}
            </button>
          </div>

          <div className="dm-auth-divider">
            <span>{t("login.or")}</span>
          </div>
          <SocialLoginButtons suppressErrors={suppressErrors} />

          <div className="dm-auth-trust">
            <span>{t("login.trust.1")}</span>
            <span>{t("login.trust.2")}</span>
            <span>{t("login.trust.3")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
