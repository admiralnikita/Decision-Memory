import React from "react";
import { useI18n } from "../i18n";

type OverallTrendBadgeProps = {
  trend: "WORSENING" | "IMPROVING" | "STABLE";
};

export function OverallTrendBadge({ trend }: OverallTrendBadgeProps) {
  const { t } = useI18n();
  const labels: Record<OverallTrendBadgeProps["trend"], string> = {
    WORSENING: t("overall.worsening"),
    IMPROVING: t("overall.improving"),
    STABLE: t("overall.stable")
  };
  return (
    <span className={`dm-overall-trend dm-overall-${trend.toLowerCase()}`}>
      <span className="dm-overall-icon" aria-hidden="true">
        {trend === "WORSENING" ? "↑" : null}
        {trend === "IMPROVING" ? "↓" : null}
        {trend === "STABLE" ? "–" : null}
      </span>
      {labels[trend]}
    </span>
  );
}
