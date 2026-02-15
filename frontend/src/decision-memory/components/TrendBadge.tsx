import React from "react";
import { useI18n } from "../i18n";

type TrendBadgeProps = {
  trend: "WORSENING" | "IMPROVING" | "STABLE" | "INSUFFICIENT_DATA";
};

export function TrendBadge({ trend }: TrendBadgeProps) {
  const { t } = useI18n();
  const labels: Record<TrendBadgeProps["trend"], string> = {
    WORSENING: t("trend.badge.worsening"),
    IMPROVING: t("trend.badge.improving"),
    STABLE: t("trend.badge.stable"),
    INSUFFICIENT_DATA: t("trend.badge.insufficient")
  };
  return (
    <span className={`dm-trend dm-trend-${trend.toLowerCase().replace("_", "-")}`}>
      <span className="dm-trend-icon" aria-hidden="true">
        {trend === "WORSENING" ? "↑" : null}
        {trend === "IMPROVING" ? "↓" : null}
        {trend === "STABLE" ? "–" : null}
        {trend === "INSUFFICIENT_DATA" ? "·" : null}
      </span>
      {labels[trend]}
    </span>
  );
}
