import React from "react";
import { Card } from "../../components/Card";
import { useI18n } from "../i18n";

type DecisionDebt = {
  total_decisions: number;
  evaluated_decisions: number;
  applied_decisions: number;
  debt_count: number;
  debt_ratio: number;
  summary: string;
};

type DecisionDebtCardProps = {
  debt: DecisionDebt | null;
  trend?: { period_start: string; period_end: string; debt_ratio: number }[];
  loading: boolean;
  error: string | null;
};

export function DecisionDebtCard({ debt, trend = [], loading, error }: DecisionDebtCardProps) {
  const { t } = useI18n();
  if (loading) {
    return (
      <Card className="dm-debt-card dm-glow">
        <div className="dm-card-title">{t("debt.title")}</div>
        <div className="dm-muted">{t("debt.loading")}</div>
      </Card>
    );
  }
  if (error || !debt) {
    return (
      <Card className="dm-debt-card dm-glow">
        <div className="dm-card-title">{t("debt.title")}</div>
        <div className="dm-muted">{error || t("debt.unavailable")}</div>
      </Card>
    );
  }
  const last = trend[trend.length - 1]?.debt_ratio ?? debt.debt_ratio;
  const prev = trend[trend.length - 2]?.debt_ratio ?? last;
  const direction =
    last > prev ? t("debt.trend.worsening") : last < prev ? t("debt.trend.improving") : t("debt.trend.stable");
  return (
    <Card className="dm-debt-card dm-glow">
      <div className="dm-badge dm-badge-premium">{t("debt.badge")}</div>
      <div className="dm-card-title">{t("debt.title")}</div>
      <div className="dm-debt-metric">
        <div className="dm-debt-value">{debt.debt_count}</div>
        <div className="dm-debt-label">{t("debt.label")}</div>
      </div>
      <div className="dm-debt-summary">{debt.summary}</div>
      {trend.length > 0 ? (
        <div className="dm-debt-trend">
          <div className="dm-muted">{t("debt.trend.label")}</div>
          <div className="dm-debt-trend-row">
            {trend.map((item, index) => (
              <span
                key={`${item.period_start}-${index}`}
                className={`dm-debt-dot ${item.debt_ratio >= 0.5 ? "high" : item.debt_ratio >= 0.25 ? "mid" : "low"}`}
                title={`${item.period_start} → ${item.period_end}`}
              />
            ))}
          </div>
          <div className="dm-debt-trend-note">{direction}</div>
        </div>
      ) : null}
      <div className="dm-debt-stats">
        <span className="dm-summary-chip">
          {t("debt.applied")}: {debt.applied_decisions}
        </span>
        <span className="dm-summary-chip">
          {t("debt.evaluated")}: {debt.evaluated_decisions}
        </span>
      </div>
    </Card>
  );
}
