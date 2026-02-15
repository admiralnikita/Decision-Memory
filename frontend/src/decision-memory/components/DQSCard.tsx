import React from "react";
import "../../decision-memory.css";
import { useI18n } from "../i18n";

type DQSSignals = {
  evaluation_discipline: "GOOD" | "MEDIUM" | "LOW";
  outcome_quality: "GOOD" | "MEDIUM" | "LOW";
  risk_direction: "GOOD" | "MEDIUM" | "LOW";
  repetition_penalty: "GOOD" | "MEDIUM" | "LOW";
};

type DQSData = {
  level: "STRONG" | "MODERATE" | "NEEDS_ATTENTION" | "INSUFFICIENT_DATA";
  summary: string;
  signals: DQSSignals;
};

type DQSCardProps = {
  dqs?: DQSData | null;
  loading?: boolean;
  error?: string | null;
  governanceActive?: boolean;
  insightsLimited?: boolean;
};

function renderLevel(level?: DQSData["level"]) {
  if (level === "STRONG") return { label: "dqs.level.strong", className: "dm-badge-ok" };
  if (level === "NEEDS_ATTENTION") {
    return { label: "dqs.level.needs", className: "dm-badge-risky" };
  }
  if (level === "INSUFFICIENT_DATA") {
    return { label: "dqs.level.insufficient", className: "dm-badge-unknown" };
  }
  return { label: "dqs.level.moderate", className: "dm-badge-neutral" };
}

function signalLabel(name: keyof DQSSignals) {
  if (name === "evaluation_discipline") return "dqs.signal.evaluation";
  if (name === "outcome_quality") return "dqs.signal.outcome";
  if (name === "risk_direction") return "dqs.signal.risk";
  return "dqs.signal.repetition";
}

function signalClass(value: DQSSignals[keyof DQSSignals]) {
  if (value === "GOOD") return "dm-badge-ok";
  if (value === "LOW") return "dm-badge-risky";
  return "dm-badge-neutral";
}

function buildDrivers(signals: DQSSignals, t: (key: string) => string) {
  const items: string[] = [];
  const order: Array<keyof DQSSignals> = [
    "evaluation_discipline",
    "outcome_quality",
    "risk_direction",
    "repetition_penalty",
  ];

  order.forEach((key) => {
    const value = signals[key];
    if (value === "GOOD") {
      items.push(t(`dqs.driver.${key}.good`));
    }
    if (value === "LOW") {
      items.push(t(`dqs.driver.${key}.low`));
    }
  });

  if (!items.length) {
    return [t("dqs.driver.neutral")];
  }

  return items.slice(0, 3);
}

export function DQSCard({
  dqs,
  loading,
  error,
  governanceActive = false,
  insightsLimited = false
}: DQSCardProps) {
  const { t } = useI18n();
  if (loading) {
    return (
      <div className="dm-card dm-dqs-card dm-glow">
        <div className="dm-card-title">{t("dqs.title")}</div>
        {governanceActive ? <div className="dm-badge dm-badge-premium">{t("governance.active")}</div> : null}
        <div className="dm-muted">{t("dqs.helper")}</div>
        {insightsLimited ? <div className="dm-muted">{t("dqs.limited")}</div> : null}
        <div className="dm-muted">{t("dqs.loading")}</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dm-card dm-dqs-card dm-glow">
        <div className="dm-card-title">{t("dqs.title")}</div>
        {governanceActive ? <div className="dm-badge dm-badge-premium">{t("governance.active")}</div> : null}
        <div className="dm-muted">{t("dqs.helper")}</div>
        {insightsLimited ? <div className="dm-muted">{t("dqs.limited")}</div> : null}
        <div className="dm-muted">{t("dqs.unavailable")}</div>
      </div>
    );
  }

  if (!dqs) {
    return (
      <div className="dm-card dm-dqs-card dm-glow">
        <div className="dm-card-title">{t("dqs.title")}</div>
        {governanceActive ? <div className="dm-badge dm-badge-premium">{t("governance.active")}</div> : null}
        <div className="dm-muted">{t("dqs.helper")}</div>
        {insightsLimited ? <div className="dm-muted">{t("dqs.limited")}</div> : null}
        <div className="dm-muted">{t("dqs.insufficient")}</div>
      </div>
    );
  }

  const level = renderLevel(dqs.level);
  const secondaryLink =
    dqs.level === "NEEDS_ATTENTION"
      ? { label: t("dqs.link.review"), href: "/decision-memory/history?status=APPLIED" }
      : dqs.level === "STRONG"
      ? { label: t("dqs.link.patterns"), href: "/decision-memory/patterns" }
      : null;

  return (
    <div className="dm-card dm-dqs-card dm-glow">
      <div className="dm-card-title">{t("dqs.title")}</div>
      {governanceActive ? <div className="dm-badge dm-badge-premium">{t("governance.active")}</div> : null}
      <div className="dm-muted">{t("dqs.helper")}</div>
      {insightsLimited ? <div className="dm-muted">{t("dqs.limited")}</div> : null}
      <div className="dm-card-row">
        <span className={`dm-badge ${level.className} dm-badge-premium`}>{t(level.label)}</span>
      </div>
      <div className="dm-muted">{dqs.summary}</div>
      {secondaryLink ? (
        <button
          type="button"
          className="dm-link"
          onClick={() => {
            window.location.href = secondaryLink.href;
          }}
        >
          {secondaryLink.label}
        </button>
      ) : null}
      {dqs.level !== "INSUFFICIENT_DATA" && dqs.signals ? (
        <div className="dm-signal-row">
          {(Object.keys(dqs.signals) as Array<keyof DQSSignals>).map((key) => (
            <div key={key} className="dm-signal-chip">
              <span className="dm-signal-label">{t(signalLabel(key))}</span>
              <span className={`dm-badge ${signalClass(dqs.signals[key])}`}>
                {dqs.signals[key]}
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {dqs.level !== "INSUFFICIENT_DATA" && dqs.signals ? (
        <div className="dm-dqs-drivers">
          <div className="dm-card-title">{t("dqs.drivers.title")}</div>
          <ul className="dm-dqs-drivers-list">
            {buildDrivers(dqs.signals, t).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
