import React from "react";
import "../../decision-memory.css";
import { useI18n } from "../i18n";

type Pattern = {
  risk_level?: string;
  trend?: string;
};

type TeamRiskStatusCardProps = {
  patterns: Pattern[];
};

function computeOverallTrend(patterns: Pattern[]) {
  const highRisk = patterns.filter((pattern) => pattern.risk_level === "HIGH");
  const worseningCount = highRisk.filter((pattern) => pattern.trend === "WORSENING").length;
  const improvingCount = highRisk.filter((pattern) => pattern.trend === "IMPROVING").length;
  if (worseningCount >= 2) return "WORSENING";
  if (improvingCount >= 2) return "IMPROVING";
  return "STABLE";
}

function renderLabel(trend: string) {
  if (trend === "WORSENING") return "risk.status.worsening";
  if (trend === "IMPROVING") return "risk.status.improving";
  return "risk.status.stable";
}

function renderStatusDetail(trend: string) {
  if (trend === "WORSENING") {
    return "risk.detail.worsening";
  }
  if (trend === "IMPROVING") {
    return "risk.detail.improving";
  }
  return "risk.detail.stable";
}

export function TeamRiskStatusCard({ patterns }: TeamRiskStatusCardProps) {
  const { t } = useI18n();
  const overall = computeOverallTrend(patterns);
  const statusClass =
    overall === "WORSENING"
      ? "dm-risk-status-worsening"
      : overall === "IMPROVING"
      ? "dm-risk-status-improving"
      : "dm-risk-status-stable";

  return (
    <button
      type="button"
      className="dm-card dm-risk-status-card dm-risk-status-link dm-glow"
      onClick={() => {
        const params = new URLSearchParams({
          risk_level: "HIGH",
          trend: "WORSENING",
        });
        window.location.href = `/decision-memory/patterns?${params.toString()}`;
      }}
    >
      <div className="dm-card-title">{t("risk.title")}</div>
      <div className="dm-risk-status">
        <span className={`dm-risk-status-label ${statusClass} dm-badge-risk-premium`}>
          {t(renderLabel(overall))}
        </span>
      </div>
      <div className="dm-muted">
        {t("risk.helper")}
      </div>
      <div className="dm-muted">{t(renderStatusDetail(overall))}</div>
      <div className="dm-muted">{t("risk.view")}</div>
    </button>
  );
}
