import React from "react";
import { useI18n } from "../decision-memory/i18n";

type RiskBadgeProps = {
  riskLevel: "HIGH" | "MEDIUM";
};

export function RiskBadge({ riskLevel }: RiskBadgeProps) {
  const { t } = useI18n();
  const className =
    riskLevel === "HIGH" ? "dm-risk-badge dm-risk-high" : "dm-risk-badge dm-risk-medium";
  return <span className={className}>{t(riskLevel === "HIGH" ? "risk.high" : "risk.medium")}</span>;
}
