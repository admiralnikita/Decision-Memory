import React, { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/Card";
import { SectionHeader } from "../../components/SectionHeader";
import { getContext, updateContext } from "../api/endpoints";
import { useI18n, translateBackendMessage } from "../i18n";

function parseContextId() {
  const match = window.location.pathname.match(/context\/(\d+)\/edit/);
  return match ? Number(match[1]) : null;
}

export function DecisionContextEdit() {
  const { t } = useI18n();
  const contextId = useMemo(() => parseContextId(), []);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventFormat, setEventFormat] = useState("ONLINE");
  const [attendees, setAttendees] = useState("");
  const [date, setDate] = useState("");
  const [isCompleted, setIsCompleted] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!contextId) {
      setError(t("context.error.invalid"));
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    getContext(contextId)
      .then((data) => {
        if (!mounted) return;
        setTitle(data.title || "");
        setDescription(data.description || "");
        setEventFormat(data.event_format || "ONLINE");
        setAttendees(
          typeof data.attendees_count === "number" ? String(data.attendees_count) : ""
        );
        setDate(data.date || "");
        setIsCompleted(!!data.is_completed);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("context.error.load");
        setError(translateBackendMessage(raw, t));
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [contextId, t]);

  const handleSave = async () => {
    if (!contextId) return;
    if (!title.trim()) {
      setError(t("context.create.error.title"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateContext(contextId, {
        title: title.trim(),
        description: description.trim(),
        event_format: eventFormat,
        attendees_count: attendees ? Number(attendees) : 0,
        date: date || new Date().toISOString().slice(0, 10),
        is_completed: isCompleted,
      });
      window.location.href = `/decision-memory/context/${contextId}`;
    } catch (err) {
      const raw = (err as Error).message || t("context.error.load");
      setError(translateBackendMessage(raw, t));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <section className="dm-section">
        <div className="dm-muted">{t("common.loading")}</div>
      </section>
    );
  }

  return (
    <section className="dm-section dm-create-context-page">
      <SectionHeader
        title="Edit decision context"
        subtitle="Update planning details and switch context status when needed."
      />
      <Card className="dm-form-card">
        <div className="dm-grid dm-grid-2">
          <label className="dm-field">
            Project name
            <input
              className="dm-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("context.create.placeholder.title")}
            />
            <span className="dm-field-help">Used in search, history, and reports.</span>
          </label>
          <label className="dm-field">
            Format
            <select
              className="dm-input"
              value={eventFormat}
              onChange={(e) => setEventFormat(e.target.value)}
            >
              <option value="ONLINE">{t("context.create.format.online")}</option>
              <option value="OFFLINE">{t("context.create.format.offline")}</option>
              <option value="HYBRID">{t("context.create.format.hybrid")}</option>
            </select>
            <span className="dm-field-help">Keeps matching logic relevant in search.</span>
          </label>
        </div>

        <div className="dm-grid dm-grid-3 dm-space-top">
          <label className="dm-field">
            Attendees / scale
            <input
              className="dm-input"
              type="number"
              min={0}
              value={attendees}
              onChange={(e) => setAttendees(e.target.value)}
            />
            <span className="dm-field-help">Used for scale-based recommendations.</span>
          </label>
          <label className="dm-field">
            Date
            <input
              className="dm-input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <span className="dm-field-help">Required for trend and timeline insights.</span>
          </label>
          <label className="dm-field">
            Status
            <select
              className="dm-input"
              value={isCompleted ? "completed" : "planning"}
              onChange={(e) => setIsCompleted(e.target.value === "completed")}
            >
              <option value="planning">Planning</option>
              <option value="completed">Completed</option>
            </select>
            <span className="dm-field-help">
              Set to Completed for capture/postmortem extraction.
            </span>
          </label>
        </div>

        <label className="dm-field dm-space-top">
          Description
          <textarea
            className="dm-textarea dm-textarea-elevated"
            rows={7}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("context.create.placeholder.description")}
          />
          <span className="dm-field-help">
            Include goals, constraints, and success metrics for better matching.
          </span>
        </label>

        {error ? <div className="dm-error dm-space-top">{error}</div> : null}

        <div className="dm-card-row dm-space-top">
          <button
            type="button"
            className="dm-secondary-button"
            onClick={() => {
              if (!contextId) return;
              window.location.href = `/decision-memory/context/${contextId}`;
            }}
          >
            Cancel
          </button>
          <button
            className="dm-primary-button dm-primary-button-contrast dm-primary-button-premium"
            type="button"
            onClick={handleSave}
            disabled={saving}
            data-loading={saving ? "true" : "false"}
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </Card>
    </section>
  );
}
