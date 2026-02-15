import React, { useState } from "react";
import { register } from "../api/endpoints";
import "../../decision-memory.css";
import { translateBackendMessage, useI18n } from "../i18n";

type RegisterError = {
  email?: string[];
  password1?: string[];
  password2?: string[];
  non_field_errors?: string[];
  detail?: string;
};

export function RegisterPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password1, setPassword1] = useState("");
  const [password2, setPassword2] = useState("");
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errors, setErrors] = useState<RegisterError>({});

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setErrors({});
    setSuccessMessage(null);
    try {
      await register({
        username: email,
        email,
        password1,
        password2
      });
      setSuccessMessage(t("register.message"));
    } catch (err) {
      try {
        const payload = JSON.parse((err as Error).message.replace(/^HTTP\\s\\d+:\\s*/, ""));
        setErrors(payload);
      } catch (parseError) {
        const raw = (err as Error).message || t("register.failed");
        setErrors({ detail: translateBackendMessage(raw, t) });
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="dm-auth-shell">
      <div className="dm-auth-card">
        <h2>{t("register.title")}</h2>
        <form onSubmit={handleSubmit} className="dm-auth-form">
          <label className="dm-auth-label">
            {t("register.email")}
            <input
              className="dm-input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t("register.placeholder.email")}
              required
            />
            {errors.email ? <span className="dm-error">{errors.email[0]}</span> : null}
          </label>
          <label className="dm-auth-label">
            {t("register.password")}
            <input
              className="dm-input"
              type="password"
              value={password1}
              onChange={(event) => setPassword1(event.target.value)}
              placeholder={t("register.placeholder.password")}
              required
            />
            {errors.password1 ? <span className="dm-error">{errors.password1[0]}</span> : null}
          </label>
          <label className="dm-auth-label">
            {t("register.confirm")}
            <input
              className="dm-input"
              type="password"
              value={password2}
              onChange={(event) => setPassword2(event.target.value)}
              placeholder={t("register.placeholder.confirm")}
              required
            />
            {errors.password2 ? <span className="dm-error">{errors.password2[0]}</span> : null}
          </label>
          {errors.detail ? <div className="dm-error">{errors.detail}</div> : null}
          {errors.non_field_errors ? (
            <div className="dm-error">{errors.non_field_errors[0]}</div>
          ) : null}
          {successMessage ? <div className="dm-muted">{successMessage}</div> : null}
          <button className="dm-primary-button" type="submit" disabled={loading}>
            {loading ? t("register.creating") : t("register.button")}
          </button>
        </form>
      </div>
    </div>
  );
}
