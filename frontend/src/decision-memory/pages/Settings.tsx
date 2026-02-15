import React, { useEffect, useMemo, useState } from "react";
import { SectionHeader } from "../../components/SectionHeader";
import { Card } from "../../components/Card";
import { useAuth } from "../auth/useAuth";
import { fetchTeamSettings, updateTeamSettings, type TeamSettings } from "../../api/teamSettings";
import { translateBackendMessage, useI18n } from "../i18n";
import { useTheme } from "../theme";

export function Settings() {
  const { user, setUserRole, isReadOnly, logout } = useAuth();
  const { language, setLanguage, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const currentRole = user?.role === "viewer" ? "viewer" : "editor";
  const [settings, setSettings] = useState<TeamSettings | null>(null);
  const [draft, setDraft] = useState<TeamSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [shareExpiry, setShareExpiry] = useState<string | null>(null);
  const [shareLoading, setShareLoading] = useState(false);
  const teamId = localStorage.getItem("active_team_id");
  const activeTeamName = localStorage.getItem("active_team_name") || t("team.select");
  const teamRole = localStorage.getItem("team_role") || "OWNER";
  const canShare = currentRole === "editor" && teamRole === "OWNER";
  const isDirty = useMemo(() => {
    if (!settings || !draft) return false;
    return JSON.stringify(settings) !== JSON.stringify(draft);
  }, [settings, draft]);

  useEffect(() => {
    let mounted = true;
    if (!teamId) {
      setLoading(false);
      setError(t("settings.error.team"));
      return () => {
        mounted = false;
      };
    }
    setLoading(true);
    fetchTeamSettings(teamId)
      .then((data) => {
        if (!mounted) return;
        if (!data) {
          setError(t("settings.error.load"));
          return;
        }
        setSettings(data);
        setDraft(data);
        setError(null);
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [teamId]);

  const handleSave = async () => {
    if (!teamId || !draft || saving || !isDirty || isReadOnly) return;
    setSaving(true);
    setError(null);
    const updated = await updateTeamSettings(teamId, draft);
    if (!updated) {
      setError(t("settings.error.save"));
      setSaving(false);
      return;
    }
    setSettings(updated);
    setDraft(updated);
    setSaving(false);
  };

  const handleShareLink = async () => {
    if (!teamId || shareLoading) return;
    setShareLoading(true);
    setShareStatus(null);
    setShareExpiry(null);
    try {
      const baseUrl =
        (import.meta as { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL ||
        "http://127.0.0.1:8000";
      const token = localStorage.getItem("access_token");
      const response = await fetch(`${baseUrl}/api/teams/${teamId}/share-links/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ttl_hours: 168 }),
      });
      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || t("settings.error.share"));
      }
      const payload = await response.json();
      if (payload?.url) {
        await navigator.clipboard.writeText(payload.url);
        setShareStatus(t("settings.share.copied"));
        setShareExpiry(payload.expires_at || null);
      } else {
        throw new Error(t("settings.error.share"));
      }
    } catch (err) {
      const raw = (err as Error).message || t("settings.error.share");
      setShareStatus(translateBackendMessage(raw, t));
    } finally {
      setShareLoading(false);
    }
  };

  return (
    <section className="dm-section">
      <div className="dm-header-row">
        <SectionHeader
          title={t("settings.title")}
          subtitle={t("settings.subtitle")}
        />
        <button
          type="button"
          className="dm-primary-button"
          onClick={handleSave}
          disabled={!isDirty || saving || isReadOnly || loading}
          data-loading={saving ? "true" : "false"}
        >
          {saving ? t("settings.save.loading") : t("settings.save")}
        </button>
      </div>

      <div className="dm-settings-hero">
        <div>
          <div className="dm-settings-hero-title">{t("settings.hero.title")}</div>
          <div className="dm-settings-hero-subtitle">{t("settings.hero.subtitle")}</div>
        </div>
        <div className="dm-settings-hero-pill">{t("settings.hero.pill")}</div>
      </div>

      {isReadOnly ? (
        <Card>
          <div className="dm-muted">{t("settings.readonly")}</div>
        </Card>
      ) : null}

      {loading ? (
        <Card>
          <div className="dm-muted">{t("settings.loading")}</div>
        </Card>
      ) : error ? (
        <Card>
          <div className="dm-error">{error || t("settings.error")}</div>
        </Card>
      ) : null}

      <Card>
        <div className="dm-card-title">{t("settings.team.title")}</div>
        <div className="dm-muted">{t("settings.team.helper")}</div>
        <div className="dm-subscription-link-card dm-space-top">
          <div>
            <div className="dm-subscription-link-title">{t("settings.subscription.title")}</div>
            <div className="dm-muted">{t("settings.subscription.subtitle")}</div>
            <div className="dm-subscription-link-plan">
              {t("settings.subscription.current")}{" "}
              <strong>{t(`settings.plan.${draft?.plan ?? "free"}`)}</strong>
            </div>
          </div>
          <button
            type="button"
            className="dm-cta-button"
            onClick={() => {
              window.location.href = "/decision-memory/settings/subscription";
            }}
          >
            {t("settings.subscription.manage")}
          </button>
        </div>
        <div className="dm-team-cta dm-space-top">
          <div className="dm-team-cta-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" role="presentation">
              <path
                d="M5 7.5c0-2.2 1.8-4 4-4h6c2.2 0 4 1.8 4 4v1.2c0 2.2-1.8 4-4 4H9c-2.2 0-4-1.8-4-4V7.5z"
                fill="currentColor"
                opacity="0.25"
              />
              <path
                d="M7.5 10.5h9M8 15.5h8m-6.5 4h5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="dm-team-cta-body">
            <div className="dm-team-cta-title">{t("settings.team.cta.title")}</div>
            <div className="dm-team-cta-subtitle">{t("settings.team.cta.subtitle")}</div>
            <div className="dm-team-cta-meta">
              <span className="dm-team-cta-label">{t("settings.team.cta.active")}</span>
              <span className="dm-team-cta-value">{activeTeamName}</span>
            </div>
          </div>
          <button
            type="button"
            className="dm-cta-button"
            onClick={() => {
              window.location.href = "/decision-memory/team";
            }}
          >
            {t("settings.team.manage")}
          </button>
        </div>
        <div className="dm-space-top">
          <div className="dm-muted dm-team-cta-note">{t("settings.team.cta.note")}</div>
        </div>
        <div className="dm-space-top dm-grid dm-grid-2">
          <label className="dm-field">
            <span>{t("settings.team.default_report")}</span>
            <select
              className="dm-input"
              value={draft?.default_report_days ?? 60}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, default_report_days: Number(event.target.value) })
              }
              disabled={isReadOnly}
            >
              <option value={30}>{t("settings.team.default.30")}</option>
              <option value={60}>{t("settings.team.default.60")}</option>
              <option value={90}>{t("settings.team.default.90")}</option>
            </select>
          </label>
          <label className="dm-field">
            <span>{t("settings.team.default_sla")}</span>
            <select
              className="dm-input"
              value={draft?.default_sla_days ?? 14}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, default_sla_days: Number(event.target.value) })
              }
              disabled={isReadOnly}
            >
              <option value={7}>{t("settings.team.default_sla.7")}</option>
              <option value={14}>{t("settings.team.default_sla.14")}</option>
              <option value={30}>{t("settings.team.default_sla.30")}</option>
            </select>
          </label>
          <label className="dm-field">
            <span>{t("settings.team.scale")}</span>
            <select
              className="dm-input"
              value={draft?.evaluation_scale_max ?? 10}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, evaluation_scale_max: Number(event.target.value) })
              }
              disabled={isReadOnly}
            >
              <option value={5}>{t("settings.team.scale.5")}</option>
              <option value={10}>{t("settings.team.scale.10")}</option>
            </select>
          </label>
        </div>
        <div className="dm-space-top">
          <label className="dm-field">
            <span>{t("settings.team.language")}</span>
            <select
              className="dm-input"
              value={language}
              onChange={(event) => setLanguage(event.target.value as "en" | "ru" | "pt")}
            >
              <option value="en">{t("settings.team.language.en")}</option>
              <option value="ru">{t("settings.team.language.ru")}</option>
              <option value="pt">{t("settings.team.language.pt")}</option>
            </select>
          </label>
        </div>
        <div className="dm-space-top">
          <label className="dm-field">
            <span>{t("settings.team.theme")}</span>
            <select
              className="dm-input"
              value={theme}
              onChange={(event) => setTheme(event.target.value as "light" | "dark")}
            >
              <option value="light">{t("theme.light")}</option>
              <option value="dark">{t("theme.dark")}</option>
            </select>
          </label>
        </div>
      </Card>

      <Card>
        <div className="dm-card-title">{t("settings.framework.title")}</div>
        <div className="dm-muted">{t("settings.framework.helper")}</div>
        <div className="dm-space-top dm-grid dm-grid-2">
          <label className="dm-field">
            <span>{t("settings.framework.coverage")}</span>
            <select
              className="dm-input"
              value={draft?.min_evaluation_coverage ?? "0.70"}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, min_evaluation_coverage: event.target.value })
              }
              disabled={isReadOnly}
            >
              <option value="0.50">{t("settings.framework.coverage.50")}</option>
              <option value="0.60">{t("settings.framework.coverage.60")}</option>
              <option value="0.70">{t("settings.framework.coverage.70")}</option>
              <option value="0.80">{t("settings.framework.coverage.80")}</option>
              <option value="0.90">{t("settings.framework.coverage.90")}</option>
            </select>
          </label>
          <label className="dm-field">
            <span>{t("settings.framework.snapshot")}</span>
            <select
              className="dm-input"
              value={draft?.snapshot_frequency ?? "weekly"}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, snapshot_frequency: event.target.value as "weekly" | "biweekly" })
              }
              disabled={isReadOnly}
            >
              <option value="weekly">{t("settings.framework.snapshot.weekly")}</option>
              <option value="biweekly">{t("settings.framework.snapshot.biweekly")}</option>
            </select>
          </label>
        </div>
      </Card>

      <Card>
        <div className="dm-card-title">{t("settings.governance.title")}</div>
        <div className="dm-muted">{t("settings.governance.helper")}</div>
        <div className="dm-space-top dm-grid dm-grid-2">
          <label className="dm-field">
            <span>{t("settings.governance.mode")}</span>
            <select
              className="dm-input"
              value={draft?.governance_enabled ? "enabled" : "disabled"}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, governance_enabled: event.target.value === "enabled" })
              }
              disabled={isReadOnly}
            >
              <option value="disabled">{t("settings.governance.disabled")}</option>
              <option value="enabled">{t("settings.governance.enabled")}</option>
            </select>
          </label>
          <label className="dm-field">
            <span>{t("settings.governance.min")}</span>
            <select
              className="dm-input"
              value={draft?.min_evaluated_decisions ?? 5}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, min_evaluated_decisions: Number(event.target.value) })
              }
              disabled={isReadOnly}
            >
              <option value={3}>{t("settings.governance.min.3")}</option>
              <option value={5}>{t("settings.governance.min.5")}</option>
              <option value={10}>{t("settings.governance.min.10")}</option>
            </select>
          </label>
          <label className="dm-field">
            <span>{t("settings.governance.threshold")}</span>
            <select
              className="dm-input"
              value={draft?.risk_escalation_weeks ?? 4}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, risk_escalation_weeks: Number(event.target.value) })
              }
              disabled={isReadOnly}
            >
              <option value={2}>{t("settings.governance.weeks.2")}</option>
              <option value={4}>{t("settings.governance.weeks.4")}</option>
            </select>
          </label>
          <label className="dm-field">
            <span>{t("settings.governance.executive")}</span>
            <select
              className="dm-input"
              value={draft?.executive_only_insights ? "enabled" : "disabled"}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, executive_only_insights: event.target.value === "enabled" })
              }
              disabled={isReadOnly}
            >
              <option value="disabled">{t("settings.toggle.disabled")}</option>
              <option value="enabled">{t("settings.toggle.enabled")}</option>
            </select>
          </label>
        </div>
      </Card>

      <Card>
        <div className="dm-card-title">{t("settings.access.title")}</div>
        <div className="dm-muted">{t("settings.access.helper")}</div>
        <div className="dm-space-top">
          <label className="dm-radio-row">
            <input
              type="radio"
              name="role"
              value="editor"
              checked={currentRole === "editor"}
              onChange={() => setUserRole("editor")}
            />
            <span>{t("settings.role.editor")}</span>
          </label>
          <label className="dm-radio-row">
            <input
              type="radio"
              name="role"
              value="viewer"
              checked={currentRole === "viewer"}
              onChange={() => setUserRole("viewer")}
            />
            <span>{t("settings.role.viewer")}</span>
          </label>
          <div className="dm-muted dm-space-top">{t("settings.members.note")}</div>
        </div>
      </Card>

      <Card>
        <div className="dm-card-title">{t("settings.sharing.title")}</div>
        <div className="dm-muted">{t("settings.sharing.helper")}</div>
        <div className="dm-space-top dm-grid dm-grid-2">
          <label className="dm-field">
            <span>{t("settings.sharing.ttl")}</span>
            <select
              className="dm-input"
              value={draft?.share_link_ttl_hours ?? 168}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, share_link_ttl_hours: Number(event.target.value) })
              }
              disabled={isReadOnly}
            >
              <option value={24}>{t("settings.sharing.ttl.24")}</option>
              <option value={168}>{t("settings.sharing.ttl.168")}</option>
              <option value={720}>{t("settings.sharing.ttl.720")}</option>
            </select>
          </label>
          <label className="dm-field">
            <span>{t("settings.sharing.allow")}</span>
            <select
              className="dm-input"
              value={draft?.allow_share_links ? "enabled" : "disabled"}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, allow_share_links: event.target.value === "enabled" })
              }
              disabled={isReadOnly}
            >
              <option value="enabled">{t("settings.toggle.enabled")}</option>
              <option value="disabled">{t("settings.toggle.disabled")}</option>
            </select>
          </label>
        </div>
        {canShare ? (
          <div className="dm-space-top">
            <button
              type="button"
              className="dm-secondary-button"
              onClick={handleShareLink}
              disabled={shareLoading || !draft?.allow_share_links}
            >
              {shareLoading ? t("settings.share.generating") : t("settings.share.button")}
            </button>
            {shareStatus ? (
              <div className="dm-muted dm-space-top">
                {shareStatus}
                {shareExpiry ? ` ${t("settings.share.expires").replace("{time}", shareExpiry)}.` : ""}
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      <Card>
        <div className="dm-card-title">{t("settings.retention.title")}</div>
        <div className="dm-muted">{t("settings.retention.helper")}</div>
        <div className="dm-space-top dm-grid dm-grid-2">
          <label className="dm-field">
            <span>{t("settings.retention.label")}</span>
            <select
              className="dm-input"
              value={draft?.data_retention_months ?? 12}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, data_retention_months: Number(event.target.value) })
              }
              disabled={isReadOnly}
            >
              <option value={6}>{t("settings.retention.6")}</option>
              <option value={12}>{t("settings.retention.12")}</option>
              <option value={24}>{t("settings.retention.24")}</option>
            </select>
          </label>
        </div>
      </Card>

      <Card>
        <div className="dm-card-title">{t("settings.notifications.title")}</div>
        <div className="dm-muted">{t("settings.notifications.helper")}</div>
        <div className="dm-space-top dm-grid dm-grid-2">
          <label className="dm-field">
            <span>{t("settings.notifications.weekly")}</span>
            <select
              className="dm-input"
              value={draft?.weekly_summary_enabled ? "enabled" : "disabled"}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, weekly_summary_enabled: event.target.value === "enabled" })
              }
              disabled={isReadOnly}
            >
              <option value="disabled">{t("settings.toggle.disabled")}</option>
              <option value="enabled">{t("settings.toggle.enabled")}</option>
            </select>
          </label>
          <label className="dm-field">
            <span>{t("settings.notifications.quality")}</span>
            <select
              className="dm-input"
              value={draft?.quality_decline_alert_enabled ? "enabled" : "disabled"}
              onChange={(event) =>
                setDraft((prev) => prev && { ...prev, quality_decline_alert_enabled: event.target.value === "enabled" })
              }
              disabled={isReadOnly}
            >
              <option value="disabled">{t("settings.toggle.disabled")}</option>
              <option value="enabled">{t("settings.toggle.enabled")}</option>
            </select>
          </label>
        </div>
      </Card>

      <Card>
        <div className="dm-card-title">{t("settings.account.title")}</div>
        <div className="dm-muted">{t("settings.account.helper")}</div>
        <div className="dm-space-top">
          <button
            type="button"
            className="dm-secondary-button"
            onClick={() => {
              logout();
              window.location.href = "/decision-memory/login";
            }}
          >
            {t("settings.account.logout")}
          </button>
        </div>
      </Card>
    </section>
  );
}
