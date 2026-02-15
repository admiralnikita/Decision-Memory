import React, { useState } from "react";
import { createContext } from "../api/endpoints";
import { Card } from "../../components/Card";
import { SectionHeader } from "../../components/SectionHeader";
import { useI18n } from "../i18n";

export function DecisionContextCreate() {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventType, setEventType] = useState("feature");
  const [eventFormat, setEventFormat] = useState("ONLINE");
  const [attendees, setAttendees] = useState("");
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const descriptionMinLength = 30;

  const decisionTypeLabel = {
    feature: t("context.create.type.feature"),
    experiment: t("context.create.type.experiment"),
    release: t("context.create.type.release"),
  }[eventType] || t("context.create.type.feature");

  const normalizedDescription = description.trim();
  const isDescriptionValid = normalizedDescription.length >= descriptionMinLength;
  const descriptionLength = normalizedDescription.length;
  const descriptionProgress = Math.min(
    100,
    Math.round((descriptionLength / descriptionMinLength) * 100)
  );

  const applyTemplate = () => {
    const template = t("context.create.template.body")
      .replace("{goal}", "")
      .replace("{audience}", "")
      .replace("{success}", "")
      .replace("{constraints}", "");
    setDescription(template);
  };

  const addDescriptionSection = (label: string) => {
    const token = `${label}: `;
    if (description.includes(token)) return;
    const needsSpacing = description.trim().length > 0 ? "\n" : "";
    setDescription(`${description}${needsSpacing}${token}`);
  };

  const handleSubmit = async () => {
    if (!title.trim()) {
      setError(t("context.create.error.title"));
      return;
    }
    if (!isDescriptionValid) {
      setError(
        t("context.create.error.description").replace("{min}", String(descriptionMinLength))
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const resolvedDate = date || new Date().toISOString().slice(0, 10);
      const descriptionWithType = `${t("context.create.type.label")}: ${decisionTypeLabel}\n\n${normalizedDescription}`;
      const payload = {
        title: title.trim(),
        description: descriptionWithType,
        event_format: eventFormat,
        attendees_count: attendees ? Number(attendees) : undefined,
        date: resolvedDate,
        is_completed: false,
      };
      const created = await createContext(payload);
      window.location.href = `/decision-memory/context/${created.id}`;
    } catch (err) {
      setError((err as Error).message || t("context.create.error.generic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dm-section dm-create-context-page">
      <SectionHeader title={t("context.create.title")} subtitle={t("context.create.subtitle")} />
      <div className="dm-create-hero">
        <div className="dm-create-hero-title">{t("context.create.hero.title")}</div>
        <div className="dm-create-hero-subtitle">{t("context.create.hero.subtitle")}</div>
        <div className="dm-create-hero-grid">
          <div className="dm-create-hero-item">
            <span>{t("context.create.field.type")}</span>
            <strong>{decisionTypeLabel}</strong>
          </div>
          <div className="dm-create-hero-item">
            <span>{t("context.create.field.format")}</span>
            <strong>
              {{
                ONLINE: t("context.create.format.online"),
                OFFLINE: t("context.create.format.offline"),
                HYBRID: t("context.create.format.hybrid"),
              }[eventFormat] || t("common.none")}
            </strong>
          </div>
          <div className="dm-create-hero-item">
            <span>{t("context.create.field.attendees")}</span>
            <strong>{attendees || t("common.none")}</strong>
          </div>
        </div>
      </div>
      <Card className="dm-form-card">
        <div className="dm-context-create-intro">
          <div className="dm-card-title">{t("context.create.intro.title")}</div>
          <div className="dm-muted">{t("context.create.intro.subtitle")}</div>
        </div>
        <div className="dm-create-stage">
          <div className="dm-create-stage-head">
            <div className="dm-create-stage-step">01</div>
            <div>
              <div className="dm-card-title">{t("context.create.stage.identity.title")}</div>
              <div className="dm-muted">{t("context.create.stage.identity.subtitle")}</div>
            </div>
          </div>
          <div className="dm-grid dm-grid-2">
            <label className="dm-field">
              {t("context.create.field.project_name")}
              <input
                className="dm-input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t("context.create.placeholder.title")}
              />
              <span className="dm-field-help">{t("context.create.help.title")}</span>
            </label>
            <label className="dm-field">
              {t("context.create.field.type")}
              <select className="dm-input" value={eventType} onChange={(e) => setEventType(e.target.value)}>
                <option value="feature">{t("context.create.type.feature")}</option>
                <option value="experiment">{t("context.create.type.experiment")}</option>
                <option value="release">{t("context.create.type.release")}</option>
              </select>
              <span className="dm-field-help">{t("context.create.help.type")}</span>
            </label>
          </div>
        </div>
        <div className="dm-create-stage dm-space-top">
          <div className="dm-create-stage-head">
            <div className="dm-create-stage-step">02</div>
            <div>
              <div className="dm-card-title">{t("context.create.stage.delivery.title")}</div>
              <div className="dm-muted">{t("context.create.stage.delivery.subtitle")}</div>
            </div>
          </div>
          <div className="dm-grid dm-grid-3">
            <label className="dm-field">
              {t("context.create.field.format")}
              <select className="dm-input" value={eventFormat} onChange={(e) => setEventFormat(e.target.value)}>
                <option value="ONLINE">{t("context.create.format.online")}</option>
                <option value="OFFLINE">{t("context.create.format.offline")}</option>
                <option value="HYBRID">{t("context.create.format.hybrid")}</option>
              </select>
              <span className="dm-field-help">{t("context.create.help.format")}</span>
            </label>
            <label className="dm-field">
              {t("context.create.field.attendees")}
              <input
                className="dm-input"
                type="number"
                min={0}
                value={attendees}
                onChange={(e) => setAttendees(e.target.value)}
              />
              <span className="dm-field-help">{t("context.create.help.attendees")}</span>
            </label>
            <label className="dm-field">
              {t("context.create.field.date")}
              <input className="dm-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              <span className="dm-field-help">{t("context.create.help.date")}</span>
            </label>
          </div>
        </div>
        <label className="dm-field dm-space-top dm-description-field">
          <div className="dm-create-stage-head">
            <div className="dm-create-stage-step">03</div>
            <div>
              <div className="dm-card-title">{t("context.create.field.project_description")}</div>
              <div className="dm-muted">{t("context.create.stage.description.subtitle")}</div>
            </div>
          </div>
          <div className="dm-description-toolbar">
            <div className="dm-description-assist">
              <button
                type="button"
                className="dm-description-chip"
                onClick={() => addDescriptionSection(t("context.create.template.goal"))}
              >
                {t("context.create.template.goal")}
              </button>
              <button
                type="button"
                className="dm-description-chip"
                onClick={() => addDescriptionSection(t("context.create.template.audience"))}
              >
                {t("context.create.template.audience")}
              </button>
              <button
                type="button"
                className="dm-description-chip"
                onClick={() => addDescriptionSection(t("context.create.template.metric"))}
              >
                {t("context.create.template.metric")}
              </button>
              <button
                type="button"
                className="dm-description-chip"
                onClick={() => addDescriptionSection(t("context.create.template.constraints"))}
              >
                {t("context.create.template.constraints")}
              </button>
            </div>
            <button type="button" className="dm-secondary-button dm-description-template" onClick={applyTemplate}>
              {t("context.create.template.button")}
            </button>
          </div>
          <textarea
            className="dm-textarea dm-textarea-elevated"
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("context.create.placeholder.description")}
          />
          <div className="dm-card-row dm-description-meta">
            <span className="dm-field-help">{t("context.create.help.description")}</span>
            <span className={`dm-field-help ${isDescriptionValid ? "" : "dm-error"}`}>
              {isDescriptionValid
                ? t("context.create.description.ready")
                : t("context.create.helper.min").replace("{min}", String(descriptionMinLength))}
            </span>
            <span className="dm-description-count">
              {t("context.create.description.chars").replace("{count}", String(descriptionLength))}
            </span>
          </div>
          <div className="dm-description-progress" aria-hidden="true">
            <span style={{ width: `${descriptionProgress}%` }} />
          </div>
        </label>
        <div className="dm-context-create-usage dm-space-top">
          <div className="dm-create-stage-head dm-create-stage-head-inline">
            <div className="dm-create-stage-step">04</div>
            <div className="dm-card-title">{t("context.create.usage.title")}</div>
          </div>
          <div className="dm-muted">{t("context.create.usage.line1")}</div>
          <div className="dm-muted">{t("context.create.usage.line2")}</div>
          <div className="dm-muted">{t("context.create.usage.line3")}</div>
        </div>
        {error ? <div className="dm-error dm-space-top">{error}</div> : null}
        <div className="dm-space-top">
          <button
            className="dm-primary-button dm-primary-button-contrast dm-primary-button-premium"
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            data-loading={saving ? "true" : "false"}
          >
            {saving ? t("context.create.saving") : t("context.create.submit")}
          </button>
        </div>
      </Card>
    </section>
  );
}
