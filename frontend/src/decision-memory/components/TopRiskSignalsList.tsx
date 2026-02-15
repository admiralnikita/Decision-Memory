import React from "react";
import "../../decision-memory.css";
import { useI18n } from "../i18n";

type Pattern = {
  pattern?: string;
  category?: string;
  risk_level?: string;
  trend?: string;
  recent_occurrences?: number;
  trend_window_days?: number;
};

type TopRiskSignalsListProps = {
  patterns: Pattern[];
};

export function TopRiskSignalsList({
  patterns,
  limit = 3
}: TopRiskSignalsListProps & { limit?: number }) {
  const { t } = useI18n();
  const items = (patterns || [])
    .filter((pattern) => pattern.risk_level === "HIGH" && pattern.trend === "WORSENING")
    .sort((a, b) => (b.recent_occurrences ?? 0) - (a.recent_occurrences ?? 0))
    .slice(0, limit);

  return (
    <div className="dm-card">
      <div className="dm-card-title">{t("toprisk.title")}</div>
      {items.length ? (
        <div className="dm-risk-list">
          {items.map((item, index) => (
            <button
              key={`${item.pattern}-${index}`}
              type="button"
              className="dm-risk-item dm-risk-link"
              onClick={() => {
                const params = new URLSearchParams({
                  risk_level: "HIGH",
                  trend: "WORSENING",
                });
                if (item.category) {
                  params.set("category", item.category);
                }
                if (item.pattern) {
                  params.set("pattern", item.pattern);
                }
                window.location.href = `/decision-memory/patterns?${params.toString()}`;
              }}
            >
              <div className="dm-risk-title">{item.pattern ?? t("toprisk.untitled")}</div>
              <div className="dm-risk-meta">
                <span>{item.category ?? t("toprisk.uncat")}</span>
                <span>
                  {t("toprisk.recent")
                    .replace("{count}", String(item.recent_occurrences ?? 0))
                    .replace("{days}", String(item.trend_window_days ?? 90))}
                </span>
              </div>
              <div className="dm-muted">{t("toprisk.subtext")}</div>
              <div className="dm-risk-cta">{t("toprisk.cta")}</div>
            </button>
          ))}
          <div className="dm-muted dm-space-top">
            {t("toprisk.helper")}
          </div>
        </div>
      ) : (
        <div className="dm-muted">{t("toprisk.empty")}</div>
      )}
    </div>
  );
}
