import React from "react";
import { StatusBadge } from "./StatusBadge";
import { useI18n } from "../decision-memory/i18n";

type PastDecisionCardProps = {
  title: string;
  outcome: "SUCCESS" | "FAILED";
  impactMetric: string;
  riskStatus: "OK" | "RISKY";
};

export function PastDecisionCard({
  title,
  outcome,
  impactMetric,
  riskStatus
}: PastDecisionCardProps) {
  const { t } = useI18n();
  const isFailed = outcome === "FAILED";
  return (
    <div className={`dm-card dm-past-card ${isFailed ? "dm-past-failed" : ""}`}>
      <div className="dm-card-row">
        <div>
          <div className="dm-past-title">{title}</div>
          <div className="dm-muted">
            {t("past.outcome")} {outcome === "FAILED" ? t("past.failed") : t("past.success")}
          </div>
        </div>
        <StatusBadge status={riskStatus} />
      </div>
      <div className="dm-past-impact">{impactMetric}</div>
      {isFailed ? <div className="dm-past-flag">{t("past.review")}</div> : null}
    </div>
  );
}
