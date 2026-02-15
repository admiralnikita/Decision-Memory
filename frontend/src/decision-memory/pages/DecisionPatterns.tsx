import React, { useEffect, useState } from "react";
import { SectionHeader } from "../../components/SectionHeader";
import { Card } from "../../components/Card";
import { RiskBadge } from "../../components/RiskBadge";
import { TrendBadge } from "../components/TrendBadge";
import { EmptyState } from "../../components/EmptyState";
import { getDecisionPatterns } from "../api/endpoints";
import { TeamRiskTrendsWidget } from "../components/TeamRiskTrendsWidget";
import { translateBackendMessage, useI18n } from "../i18n";

type PatternRow = {
  pattern: string;
  category: string;
  occurrences: number;
  avg_score: number;
  risk_level: "HIGH" | "MEDIUM";
  examples?: string[];
  trend?: "WORSENING" | "IMPROVING" | "STABLE" | "INSUFFICIENT_DATA";
  drift_status?: "DRIFTING" | "STABLE" | "INSUFFICIENT_DATA";
  drift_recent_avg?: number | null;
  drift_previous_avg?: number | null;
  drift_delta?: number | null;
  recent_occurrences?: number;
  trend_window_days?: number;
  drift_window_days?: number;
};

export function DecisionPatterns() {
  const { t } = useI18n();
  const [patterns, setPatterns] = useState<PatternRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [filters, setFilters] = useState<{
    riskLevel?: string;
    trend?: string;
    category?: string;
    pattern?: string;
  }>({});

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    const params = new URLSearchParams(window.location.search);
    setFilters({
      riskLevel: params.get("risk_level") || undefined,
      trend: params.get("trend") || undefined,
      category: params.get("category") || undefined,
      pattern: params.get("pattern") || undefined,
    });
    getDecisionPatterns()
      .then((data) => {
        if (!mounted) return;
        const normalized = Array.isArray(data) ? data : [];
        const priority: Record<string, number> = { HIGH: 0, MEDIUM: 1 };
        normalized.sort(
          (a, b) =>
            (priority[a.risk_level] ?? 2) - (priority[b.risk_level] ?? 2) ||
            (b.occurrences ?? 0) - (a.occurrences ?? 0) ||
            (a.avg_score ?? 0) - (b.avg_score ?? 0)
        );
        setPatterns(normalized);
        setError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("patterns.error");
        setError(translateBackendMessage(raw, t));
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const filteredPatterns = patterns.filter((pattern) => {
    if (filters.riskLevel && pattern.risk_level !== filters.riskLevel) return false;
    if (filters.trend && pattern.trend !== filters.trend) return false;
    if (filters.category && pattern.category !== filters.category) return false;
    if (filters.pattern && pattern.pattern !== filters.pattern) return false;
    return true;
  });

  const summary = {
    total: filteredPatterns.length,
    highRisk: filteredPatterns.filter((item) => item.risk_level === "HIGH").length,
    drifting: filteredPatterns.filter((item) => item.drift_status === "DRIFTING").length,
  };

  return (
    <section className="dm-section dm-patterns-page">
      <SectionHeader
        title={t("patterns.title")}
        subtitle={t("patterns.subtitle")}
      />
      <div className="dm-muted dm-order-hint">
        {t("patterns.order")}
      </div>
      <TeamRiskTrendsWidget patterns={patterns} />
      <Card className="dm-space-top">
        {!loading && !error ? (
          <div className="dm-table-summary">
            <div className="dm-summary-chip">{t("patterns.summary.total").replace("{count}", String(summary.total))}</div>
            <div className="dm-summary-chip">{t("patterns.summary.high").replace("{count}", String(summary.highRisk))}</div>
            <div className="dm-summary-chip">
              {t("patterns.summary.drifting").replace("{count}", String(summary.drifting))}
            </div>
          </div>
        ) : null}
        {loading ? (
          <div className="dm-muted">{t("patterns.loading")}</div>
        ) : error ? (
          <div className="dm-error">{t("common.error")} {error}</div>
        ) : filteredPatterns.length ? (
          <div className="dm-table dm-table-expandable">
            <div className="dm-table-header">
              {[
                { label: t("patterns.table.pattern"), icon: "●" },
                { label: t("patterns.table.category"), icon: "●" },
                { label: t("patterns.table.occurrences"), icon: "●" },
                { label: t("patterns.table.avg"), icon: "●" },
                { label: t("patterns.table.risk"), icon: "●" },
                { label: t("patterns.table.trend"), icon: "●" },
                { label: t("patterns.table.drift"), icon: "●" },
                { label: t("patterns.table.action"), icon: "●" },
              ].map((col) => (
                <div key={col.label} className="dm-table-cell dm-table-head">
                  <span className="dm-col-icon">{col.icon}</span>
                  <span className="dm-head-label">{col.label}</span>
                </div>
              ))}
            </div>
            {filteredPatterns.map((pattern) => {
                const isOpen = expanded === pattern.pattern;
                const examples = (pattern.examples && pattern.examples.length
                  ? pattern.examples
                  : [pattern.pattern]
                ).slice(0, 3);
                const recentCount = pattern.recent_occurrences ?? 0;
                const windowDays = pattern.trend_window_days ?? 90;
                const driftWindow = pattern.drift_window_days ?? 90;
                const trendText =
                  pattern.trend === "WORSENING"
                    ? t("patterns.trend.worsening")
                    : pattern.trend === "IMPROVING"
                      ? t("patterns.trend.improving").replace("{days}", String(windowDays))
                      : pattern.trend === "STABLE"
                        ? t("patterns.trend.stable")
                        : t("patterns.trend.insufficient");
                const driftText =
                  pattern.drift_status === "DRIFTING"
                    ? t("patterns.drift.drifting").replace("{days}", String(driftWindow))
                    : pattern.drift_status === "STABLE"
                      ? t("patterns.drift.stable")
                      : t("patterns.drift.insufficient");
                const driftBadgeClass =
                  pattern.drift_status === "DRIFTING"
                    ? "dm-badge dm-badge-risky"
                    : pattern.drift_status === "STABLE"
                      ? "dm-badge dm-badge-neutral"
                      : "dm-badge dm-badge-unknown";
              return (
                <div key={pattern.pattern} className="dm-pattern-row">
                  <button
                    type="button"
                    className="dm-table-row dm-row-button"
                    onClick={() => setExpanded(isOpen ? null : pattern.pattern)}
                  >
                    <div className="dm-table-cell">
                      <div>{pattern.pattern}</div>
                      <div className="dm-micro-stats">
                        <span className="dm-chip">
                          {t("patterns.micro.occ").replace("{count}", String(pattern.occurrences))}
                        </span>
                        <span className="dm-chip">
                          {t("patterns.micro.avg").replace("{score}", String(pattern.avg_score.toFixed(1)))}
                        </span>
                      </div>
                    </div>
                    <div className="dm-table-cell">{pattern.category}</div>
                    <div className="dm-table-cell">{pattern.occurrences}</div>
                    <div className="dm-table-cell">{pattern.avg_score.toFixed(2)}</div>
                    <div className="dm-table-cell">
                      <RiskBadge riskLevel={pattern.risk_level} />
                    </div>
                    <div className="dm-table-cell dm-trend-cell">
                      {pattern.trend ? <TrendBadge trend={pattern.trend} /> : t("common.none")}
                      <span
                        className="dm-info"
                        title={t("patterns.trend.tooltip")}
                      >
                        i
                      </span>
                    </div>
                    <div className="dm-table-cell dm-trend-cell">
                      {pattern.drift_status ? (
                        <span className={driftBadgeClass}>
                          {t(
                            pattern.drift_status === "DRIFTING"
                              ? "patterns.drift.label.drifting"
                              : pattern.drift_status === "STABLE"
                                ? "patterns.drift.label.stable"
                                : "patterns.drift.label.insufficient"
                          )}
                        </span>
                      ) : (
                        t("common.none")
                      )}
                      <span className="dm-info" title={t("patterns.drift.tooltip")}>
                        i
                      </span>
                    </div>
                    <div className="dm-table-cell">
                      <button
                        type="button"
                        className="dm-secondary-button dm-row-action"
                        onClick={(event) => {
                          event.stopPropagation();
                          const params = new URLSearchParams({ pattern: pattern.pattern });
                          window.location.href = `/decision-memory/history?${params.toString()}`;
                        }}
                      >
                        {t("patterns.row.action")}
                      </button>
                    </div>
                  </button>
                  {isOpen ? (
                    <div className="dm-pattern-detail">
                      <div className="dm-muted">
                        {t("patterns.detail")}
                      </div>
                      <div className="dm-muted dm-space-top">{trendText}</div>
                      <div className="dm-muted dm-space-top">{driftText}</div>
                      <button
                        type="button"
                        className="dm-link dm-space-top"
                        onClick={() => {
                          const params = new URLSearchParams({
                            pattern: pattern.pattern,
                          });
                          window.location.href = `/decision-memory/history?${params.toString()}`;
                        }}
                      >
                        {t("patterns.view")}
                      </button>
                      <div className="dm-pattern-examples">
                        {examples.map((example) => (
                          <div key={example} className="dm-pattern-example">
                            {example}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
            <div className="dm-table-footer">
              {t("patterns.footer")}
            </div>
          </div>
        ) : (
          <EmptyState
            title={t("patterns.empty.title")}
            description={t("patterns.empty.subtitle")}
          />
        )}
      </Card>
    </section>
  );
}
