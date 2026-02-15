import React, { useMemo } from "react";
import { Card } from "../../components/Card";
import { TrendBadge } from "./TrendBadge";
import { RiskBadge } from "../../components/RiskBadge";
import { useI18n } from "../i18n";

type Pattern = {
  pattern: string;
  category: string;
  risk_level: "HIGH" | "MEDIUM";
  trend: "WORSENING" | "IMPROVING" | "STABLE" | "INSUFFICIENT_DATA";
  recent_occurrences: number;
  avg_score: number;
};

type TeamRiskTrendsWidgetProps = {
  patterns: Pattern[];
};

function computeOverallTrend(patterns: Pattern[]) {
  const high = patterns.filter((p) => p.risk_level === "HIGH");
  const worsening = high.filter((p) => p.trend === "WORSENING").length;
  const improving = high.filter((p) => p.trend === "IMPROVING").length;
  if (worsening >= 2) return "WORSENING";
  if (improving >= 2) return "IMPROVING";
  return "STABLE";
}

export function TeamRiskTrendsWidget({ patterns }: TeamRiskTrendsWidgetProps) {
  const { t } = useI18n();
  const overallTrend = useMemo(() => computeOverallTrend(patterns), [patterns]);

  const topWorsening = useMemo(() => {
    return patterns
      .filter((p) => p.trend === "WORSENING")
      .sort((a, b) => {
        if (a.risk_level !== b.risk_level) {
          return a.risk_level === "HIGH" ? -1 : 1;
        }
        return (b.recent_occurrences ?? 0) - (a.recent_occurrences ?? 0);
      })
      .slice(0, 3);
  }, [patterns]);

  const categorySummary = useMemo(() => {
    const map = new Map<string, { worsening: number; high: number }>();
    patterns.forEach((pattern) => {
      const entry = map.get(pattern.category) || { worsening: 0, high: 0 };
      if (pattern.trend === "WORSENING") {
        entry.worsening += 1;
      }
      if (pattern.risk_level === "HIGH") {
        entry.high += 1;
      }
      map.set(pattern.category, entry);
    });
    return Array.from(map.entries()).map(([category, entry]) => ({
      category,
      ...entry
    }));
  }, [patterns]);

  if (!patterns.length) {
    return (
      <Card>
        <div className="dm-card-title">{t("teamrisk.title")}</div>
        <div className="dm-muted dm-space-top">
          {t("teamrisk.empty")}
        </div>
        <button
          type="button"
          className="dm-link dm-space-top"
          onClick={() => {
            window.location.href = "/decision-memory";
          }}
        >
          {t("teamrisk.create")}
        </button>
      </Card>
    );
  }

  return (
    <Card>
      <div className="dm-card-row">
        <div className="dm-card-title">{t("teamrisk.title")}</div>
        <button
          type="button"
          className="dm-link"
          onClick={() => {
            window.location.href = "/decision-memory/patterns";
          }}
        >
          {t("teamrisk.view")}
        </button>
      </div>
      <div className="dm-card-row dm-space-top">
        <div className="dm-card-metric">{t("teamrisk.overall")}</div>
        <TrendBadge trend={overallTrend as any} />
      </div>
      <div className="dm-muted">{t("teamrisk.window")}</div>

      <div className="dm-space-top">
        <div className="dm-card-title">{t("teamrisk.top")}</div>
        {topWorsening.length ? (
          <ul className="dm-list">
            {topWorsening.map((pattern) => (
              <li key={pattern.pattern} className="dm-trend-row">
                <span>{pattern.pattern}</span>
                <TrendBadge trend={pattern.trend} />
                <span className="dm-muted">
                  {t("teamrisk.recent")} {pattern.recent_occurrences}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="dm-muted">{t("teamrisk.none")}</div>
        )}
      </div>

      <div className="dm-space-top">
        <div className="dm-card-title">{t("teamrisk.summary")}</div>
        <div className="dm-table dm-table-compact">
          <div className="dm-table-header">
            {[t("teamrisk.table.category"), t("teamrisk.table.worsening"), t("teamrisk.table.high")].map((col) => (
              <div key={col} className="dm-table-cell dm-table-head">
                {col}
              </div>
            ))}
          </div>
          {categorySummary.map((row) => (
            <div key={row.category} className="dm-table-row">
              <div className="dm-table-cell">{row.category}</div>
              <div className="dm-table-cell">{row.worsening}</div>
              <div className="dm-table-cell">
                {row.high > 0 ? <RiskBadge riskLevel="HIGH" /> : t("common.none")}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
