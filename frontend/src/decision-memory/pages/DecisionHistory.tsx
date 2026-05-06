import React, { useEffect, useState } from "react";
import { getDecisionHistory } from "../api/endpoints";
import type { DecisionHistoryItem } from "../api/endpoints";
import { SectionHeader } from "../../components/SectionHeader";
import { Card } from "../../components/Card";
import { StatusBadge } from "../../components/StatusBadge";
import { EmptyState } from "../../components/EmptyState";
import { translateBackendMessage, useI18n } from "../i18n";
import { navigate } from "../router";

function formatRelativeTime(
  value: string | null | undefined,
  t: (key: string) => string
) {
  if (!value) return t("common.na");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return t("common.na");
  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  if (diffMinutes < 1) return t("time.just_now");
  if (diffMinutes < 60) {
    return t("time.minutes_ago").replace("{count}", String(diffMinutes));
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return t("time.hours_ago").replace("{count}", String(diffHours));
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return t("time.days_ago").replace("{count}", String(diffDays));
  }
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) {
    return t("time.months_ago").replace("{count}", String(diffMonths));
  }
  const diffYears = Math.floor(diffMonths / 12);
  return t("time.years_ago").replace("{count}", String(diffYears));
}

export function DecisionHistory() {
  const { t } = useI18n();
  const [items, setItems] = useState<DecisionHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string | null>(null);
  const [patternFilter, setPatternFilter] = useState<string | null>(null);
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    const params = new URLSearchParams(window.location.search);
    setFilterStatus(params.get("status"));
    setPatternFilter(params.get("pattern"));
    setOverdueOnly(params.get("overdue") === "1");
    getDecisionHistory()
      .then((data) => {
        if (!mounted) return;
        setItems(data.results ?? []);
        setError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("history.error");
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

  const normalizedFilter = filterStatus === "DEBT" ? "APPLIED" : filterStatus;
  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleItems = items.filter((item) => {
    if (normalizedFilter && item.status && item.status !== normalizedFilter) return false;
    if (patternFilter) {
      const haystack = `${item.title} ${item.category}`.toLowerCase();
      if (!haystack.includes(patternFilter.toLowerCase())) return false;
    }
    if (overdueOnly) {
      if (!item.latest_due_at) return false;
      const dueDate = new Date(item.latest_due_at);
      if (Number.isNaN(dueDate.getTime())) return false;
      if (dueDate >= new Date()) return false;
      if (item.status === "EVALUATED") return false;
    }
    if (normalizedSearch) {
      const searchable = [
        item.title,
        item.category,
        item.initiated_by_name || "",
        item.latest_owner_name || "",
        item.status || "",
        item.risk_status || "",
        item.warning_message || "",
      ]
        .join(" ")
        .toLowerCase();
      if (!searchable.includes(normalizedSearch)) return false;
    }
    return true;
  });

  const headerContext =
    filterStatus === "DRAFT"
      ? t("history.filter.draft")
      : filterStatus === "APPLIED"
      ? t("history.filter.applied")
      : filterStatus === "DEBT"
      ? t("history.filter.debt")
      : filterStatus === "EVALUATED"
      ? t("history.filter.evaluated")
      : overdueOnly
      ? t("history.filter.overdue")
      : patternFilter
      ? t("history.filter.pattern")
      : null;

  const summary = {
    total: visibleItems.length,
    draft: visibleItems.filter((item) => item.status === "DRAFT").length,
    applied: visibleItems.filter((item) => item.status === "APPLIED").length,
    evaluated: visibleItems.filter((item) => item.status === "EVALUATED").length,
  };

  return (
    <section className="dm-section">
      <SectionHeader
        title={t("history.title")}
        subtitle={t("history.subtitle")}
      />
      <div className="dm-history-filters">
        <button
          type="button"
          className={`dm-filter-chip ${!filterStatus ? "active" : ""}`}
          onClick={() => {
            window.history.replaceState({}, "", "/decision-memory/history");
            setFilterStatus(null);
            setOverdueOnly(false);
          }}
        >
          {t("history.filter.all")}
        </button>
        <button
          type="button"
          className={`dm-filter-chip ${filterStatus === "DEBT" ? "active" : ""}`}
          onClick={() => {
            window.history.replaceState({}, "", "/decision-memory/history?status=DEBT");
            setFilterStatus("DEBT");
            setOverdueOnly(false);
          }}
        >
          {t("history.filter.debt.short")}
        </button>
        <button
          type="button"
          className={`dm-filter-chip ${overdueOnly ? "active" : ""}`}
          onClick={() => {
            window.history.replaceState({}, "", "/decision-memory/history?overdue=1");
            setFilterStatus(null);
            setOverdueOnly(true);
          }}
        >
          {t("history.filter.overdue.short")}
        </button>
      </div>
      <div className="dm-toolbar dm-space-top">
        <input
          className="dm-input"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder={t("common.search")}
        />
        {searchQuery ? (
          <button
            type="button"
            className="dm-secondary-button"
            onClick={() => setSearchQuery("")}
          >
            {t("common.clear")}
          </button>
        ) : null}
      </div>
      {headerContext ? (
        <div className="dm-muted dm-space-top">{headerContext}</div>
      ) : null}
      <Card>
        {!loading && !error ? (
          <div className="dm-table-summary">
            <div className="dm-summary-chip">{t("history.summary.total").replace("{count}", String(summary.total))}</div>
            <div className="dm-summary-chip">{t("history.summary.draft").replace("{count}", String(summary.draft))}</div>
            <div className="dm-summary-chip">{t("history.summary.applied").replace("{count}", String(summary.applied))}</div>
            <div className="dm-summary-chip">
              {t("history.summary.evaluated").replace("{count}", String(summary.evaluated))}
            </div>
          </div>
        ) : null}
        {loading ? (
          <div className="dm-muted">{t("history.loading")}</div>
        ) : error ? (
          <div className="dm-error">{t("common.error")} {error}</div>
        ) : visibleItems.length ? (
          <div className="dm-table dm-table-history">
            <div className="dm-table-header">
                {[
                  { label: t("history.table.decision"), icon: "●" },
                  { label: t("history.table.status"), icon: "●" },
                  { label: t("history.table.avg"), icon: "●" },
                  { label: t("history.table.reused"), icon: "●" },
                  { label: t("history.table.risk"), icon: "●" },
                  { label: t("history.table.sla"), icon: "●" },
                  { label: t("history.table.action"), icon: "●" },
                ].map((col) => (
                  <div key={col.label} className="dm-table-cell dm-table-head">
                  <span className="dm-col-icon">{col.icon}</span>
                  <span className="dm-head-label">{col.label}</span>
                </div>
              ))}
            </div>
            {visibleItems.map((item, index) => {
              const status = item.status ?? "UNKNOWN";
              const actionLabel =
                status === "DRAFT"
                  ? t("history.action.apply")
                  : status === "APPLIED"
                  ? t("history.action.evaluate")
                  : t("history.action.view");
              const actionDisabled = status === "EVALUATED";
              const statusDetail =
                status === "DRAFT"
                  ? t("history.status.draft")
                  : status === "APPLIED"
                  ? t("history.status.applied")
                  : status === "EVALUATED"
                  ? t("history.status.evaluated")
                  : t("history.status.unknown");
              const actionHelp =
                status === "DRAFT"
                  ? t("history.helper.draft")
                  : status === "APPLIED"
                  ? t("history.helper.applied")
                  : status === "EVALUATED"
                  ? t("history.helper.evaluated")
                  : null;
              const overdue =
                !!item.latest_due_at &&
                new Date(item.latest_due_at).getTime() < Date.now() &&
                status !== "EVALUATED";
              return (
                <div key={item.id} className="dm-table-row">
                  <div className="dm-table-cell">
                    <div>{item.title}</div>
                    <div className="dm-muted">
                      {t("history.initiated")} {item.initiated_by_name || t("common.none")}
                    </div>
                    <div className="dm-muted">{formatRelativeTime(item.initiated_at, t)}</div>
                  </div>
                  <div className="dm-table-cell">
                    <span className={`dm-badge dm-badge-strong dm-badge-${status.toLowerCase()}`}>
                      {status}
                    </span>
                    <div className="dm-muted">{statusDetail}</div>
                  </div>
                  <div className="dm-table-cell">
                    {item.avg_efficiency_score !== null
                      ? `${item.avg_efficiency_score.toFixed(1)} / 10`
                      : t("common.none")}
                  </div>
                  <div className="dm-table-cell">{String(item.reuse_count)}</div>
                  <div className="dm-table-cell">
                    <StatusBadge key={`risk-${index}`} status={item.risk_status} />
                  </div>
                  <div className="dm-table-cell">
                    {item.latest_owner_name ? (
                      <div>{item.latest_owner_name}</div>
                    ) : (
                      <div className="dm-muted">{t("history.sla.unassigned")}</div>
                    )}
                    {item.latest_due_at ? (
                      <div className={`dm-muted ${overdue ? "dm-overdue" : ""}`}>
                        {item.latest_due_at}
                      </div>
                    ) : (
                      <div className="dm-muted">{t("history.sla.no_due")}</div>
                    )}
                    <div className={`dm-sla-chip dm-sla-${item.sla_status?.toLowerCase?.() ?? "no_due"}`}>
                      {item.sla_status === "OVERDUE"
                        ? t("history.sla.overdue")
                        : item.sla_status === "DUE_SOON"
                        ? t("history.sla.due_soon")
                        : item.sla_status === "ON_TRACK"
                        ? t("history.sla.on_track")
                        : t("history.sla.no_due")}
                    </div>
                  </div>
                  <div className="dm-table-cell">
                    <button
                      type="button"
                      className="dm-primary-button dm-history-action dm-row-action"
                      disabled={actionDisabled}
                      onClick={() => {
                        if (actionDisabled) return;
                        navigate(`/decision-memory/history/${item.id}`);
                      }}
                    >
                      {actionLabel}
                    </button>
                    {actionHelp ? <div className="dm-muted">{actionHelp}</div> : null}
                  </div>
                </div>
              );
            })}
            <div className="dm-table-footer">
              {t("history.footer")}
            </div>
          </div>
        ) : (
          <EmptyState
            title={t("history.empty.title")}
            description={t("history.empty.subtitle")}
          />
        )}
      </Card>
    </section>
  );
}
