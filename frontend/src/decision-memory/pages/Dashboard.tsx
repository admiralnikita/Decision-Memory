import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { listContexts } from "../api/endpoints";
import type { Event } from "../api/types";
import { SectionHeader } from "../../components/SectionHeader";
import { Card } from "../../components/Card";
import { EmptyState } from "../../components/EmptyState";
import { getDecisionPatterns } from "../api/endpoints";
import { TopRiskSignalsList } from "../components/TopRiskSignalsList";
import { NextActionCard } from "../components/NextActionCard";
import { DQSCard } from "../components/DQSCard";
import { DQSTrend } from "../components/DQSTrend";
import { fetchDecisionQuality, fetchDecisionQualityHistory } from "../../api/decisionQuality";
import { GuidedDemoPanel } from "../../demo/GuidedDemoPanel";
import { useAuth } from "../auth/useAuth";
import { translateBackendMessage, useI18n } from "../i18n";
import { fetchTeamSettings } from "../../api/teamSettings";
import { fetchDecisionDebt, fetchDecisionDebtTrend, getDecisionHistory, fetchDecisionSlaSummary } from "../api/endpoints";
import { DecisionDebtCard } from "../components/DecisionDebtCard";

export function Dashboard() {
  const { isReadOnly } = useAuth();
  const { t } = useI18n();
  const [contexts, setContexts] = useState<Event[]>([]);
  const [patterns, setPatterns] = useState<any[]>([]);
  const [patternsLoading, setPatternsLoading] = useState(true);
  const [patternsError, setPatternsError] = useState<string | null>(null);
  const [dqs, setDqs] = useState<any>(null);
  const [dqsLoading, setDqsLoading] = useState(true);
  const [dqsError, setDqsError] = useState<string | null>(null);
  const [dqsHistory, setDqsHistory] = useState<any[]>([]);
  const [dqsHistoryLoading, setDqsHistoryLoading] = useState(true);
  const [dqsHistoryError, setDqsHistoryError] = useState<string | null>(null);
  const [dqsRangeFrom, setDqsRangeFrom] = useState("");
  const [dqsRangeTo, setDqsRangeTo] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfAllowed, setPdfAllowed] = useState<boolean | null>(null);
  const [governanceActive, setGovernanceActive] = useState(false);
  const [insightsLimited, setInsightsLimited] = useState(false);
  const [debt, setDebt] = useState<any>(null);
  const [debtLoading, setDebtLoading] = useState(true);
  const [debtError, setDebtError] = useState<string | null>(null);
  const [debtTrend, setDebtTrend] = useState<any[]>([]);
  const [debtTrendLoading, setDebtTrendLoading] = useState(true);
  const [slaSummary, setSlaSummary] = useState<any>(null);
  const [slaSummaryLoading, setSlaSummaryLoading] = useState(true);
  const [slaSummaryError, setSlaSummaryError] = useState<string | null>(null);
  const [statusCounts, setStatusCounts] = useState<{ DRAFT: number; APPLIED: number; EVALUATED: number }>({
    DRAFT: 0,
    APPLIED: 0,
    EVALUATED: 0,
  });
  const [searchTerm, setSearchTerm] = useState("");
  const [historyItems, setHistoryItems] = useState<any[]>([]);
  const [periodPreset, setPeriodPreset] = useState("last_90");
  const [searchPulse, setSearchPulse] = useState(false);

  useEffect(() => {
    let mounted = true;
    listContexts()
      .then((data) => {
        if (!mounted) return;
        setContexts(data);
      })
      .catch(() => {
        if (!mounted) return;
        setContexts([]);
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let mounted = true;
    setSlaSummaryLoading(true);
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setSlaSummary(null);
      setSlaSummaryError(t("dashboard.error.team"));
      setSlaSummaryLoading(false);
      return () => {
        mounted = false;
      };
    }
    fetchDecisionSlaSummary(teamId)
      .then((data) => {
        if (!mounted) return;
        setSlaSummary(data);
        setSlaSummaryError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("dashboard.error.sla");
        setSlaSummaryError(translateBackendMessage(raw, t));
      })
      .finally(() => {
        if (!mounted) return;
        setSlaSummaryLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey, t]);

  useEffect(() => {
    let mounted = true;
    setPatternsLoading(true);
    getDecisionPatterns()
      .then((data) => {
        if (!mounted) return;
        setPatterns(data || []);
        setPatternsError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("dashboard.error.patterns");
        setPatternsError(translateBackendMessage(raw, t));
      })
      .finally(() => {
        if (!mounted) return;
        setPatternsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let mounted = true;
    setDqsLoading(true);
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setDqs(null);
      setDqsError(t("dashboard.error.team"));
      setDqsLoading(false);
      return () => {
        mounted = false;
      };
    }
    fetchDecisionQuality(teamId, dqsRangeFrom || undefined, dqsRangeTo || undefined)
      .then((data) => {
        if (!mounted) return;
        if (!data) {
          setDqs(null);
        setDqsError(t("dashboard.error.dqs"));
          return;
        }
        setDqs(data);
        setDqsError(null);
      })
      .finally(() => {
        if (!mounted) return;
        setDqsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey, dqsRangeFrom, dqsRangeTo]);

  useEffect(() => {
    let mounted = true;
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setDebt(null);
      setDebtError(t("dashboard.error.team"));
      setDebtLoading(false);
      return () => {
        mounted = false;
      };
    }
    setDebtLoading(true);
    fetchDecisionDebt(teamId)
      .then((data) => {
        if (!mounted) return;
        setDebt(data);
        setDebtError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("debt.unavailable");
        setDebtError(translateBackendMessage(raw, t));
      })
      .finally(() => {
        if (!mounted) return;
        setDebtLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let mounted = true;
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setDebtTrend([]);
      setDebtTrendLoading(false);
      return () => {
        mounted = false;
      };
    }
    setDebtTrendLoading(true);
    fetchDecisionDebtTrend(teamId, 8)
      .then((data) => {
        if (!mounted) return;
        setDebtTrend(data?.items || []);
      })
      .catch(() => {
        if (!mounted) return;
        setDebtTrend([]);
      })
      .finally(() => {
        if (!mounted) return;
        setDebtTrendLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let mounted = true;
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setGovernanceActive(false);
      setInsightsLimited(false);
      return () => {
        mounted = false;
      };
    }
    Promise.all([fetchTeamSettings(teamId), getDecisionHistory().catch(() => ({ results: [] as any[] }))])
      .then(([settings, history]) => {
        if (!mounted) return;
        setPdfAllowed(!!settings?.plan_caps?.pdf_reports);
        const governanceOn = !!settings?.governance_enabled;
        setGovernanceActive(governanceOn);
        if (!governanceOn) {
          setInsightsLimited(false);
          // continue to compute counts even if governance is off
        }
        const minCoverage = Number(settings?.min_evaluation_coverage ?? "0.70");
        const items = history?.results ?? [];
        setHistoryItems(items);
        const total = items.length;
        const evaluated = items.filter((item: any) => item.status === "EVALUATED").length;
        const coverage = total > 0 ? evaluated / total : 0;
        setInsightsLimited(total === 0 || coverage < minCoverage);
        const draftCount = items.filter((item: any) => item.status === "DRAFT").length;
        const appliedCount = items.filter((item: any) => item.status === "APPLIED").length;
        setStatusCounts({
          DRAFT: draftCount,
          APPLIED: appliedCount,
          EVALUATED: evaluated,
        });
      })
      .catch(() => {
        if (!mounted) return;
        setPdfAllowed(null);
        setGovernanceActive(false);
        setInsightsLimited(false);
        setHistoryItems([]);
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    let mounted = true;
    setDqsHistoryLoading(true);
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setDqsHistory([]);
      setDqsHistoryError(t("dashboard.error.team"));
      setDqsHistoryLoading(false);
      return () => {
        mounted = false;
      };
    }
    fetchDecisionQualityHistory(teamId, 8, dqsRangeFrom || undefined, dqsRangeTo || undefined)
      .then((items) => {
        if (!mounted) return;
        setDqsHistory(items || []);
        setDqsHistoryError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("dashboard.error.history");
        setDqsHistoryError(translateBackendMessage(raw, t));
      })
      .finally(() => {
        if (!mounted) return;
        setDqsHistoryLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [reloadKey, dqsRangeFrom, dqsRangeTo]);
  useEffect(() => {
    const handler = () => {
      setReloadKey((value) => value + 1);
    };
    window.addEventListener("team:changed", handler as EventListener);
    return () => window.removeEventListener("team:changed", handler as EventListener);
  }, []);

  const handleDownloadReport = async () => {
    if (pdfLoading) return;
    if (pdfAllowed === false) {
      setPdfError(t("dashboard.error.report.plan"));
      return;
    }
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setPdfError(t("dashboard.error.report.team"));
      return;
    }
    setPdfError(null);
    setPdfLoading(true);
    try {
      const token = localStorage.getItem("access_token");
      const activeTeamId = localStorage.getItem("active_team_id");
      const baseUrl =
        (import.meta as { env?: { VITE_API_BASE_URL?: string } }).env?.VITE_API_BASE_URL ||
        "http://127.0.0.1:8000";
      const response = await fetch(
        `${baseUrl}/api/teams/${teamId}/reports/decision-quality.pdf?days=60&edition=investor`,
        {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(activeTeamId ? { "X-Team-ID": activeTeamId } : {}),
          },
        }
      );
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(errorText || t("dashboard.error.report"));
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `decision_quality_report_${teamId}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const raw = (err as Error).message || t("dashboard.error.report");
      setPdfError(translateBackendMessage(raw, t));
    } finally {
      setPdfLoading(false);
    }
  };
  const filteredContexts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return contexts;
    return contexts.filter((ctx) =>
      [ctx.title, ctx.description, ctx.event_type].filter(Boolean).join(" ").toLowerCase().includes(term)
    );
  }, [contexts, searchTerm]);

  const filteredDecisions = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return [];
    return historyItems.filter((item) =>
      [item.title, item.category, item.impact_metric].filter(Boolean).join(" ").toLowerCase().includes(term)
    );
  }, [historyItems, searchTerm]);

  const highlightText = (text: string) => {
    const term = searchTerm.trim();
    if (!term) return text;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "ig");
    const parts = text.split(regex);
    const matches = text.match(regex) || [];
    return (
      <>
        {parts.map((part, idx) => (
          <React.Fragment key={`${part}-${idx}`}>
            {part}
            {matches[idx] ? <mark className="dm-highlight">{matches[idx]}</mark> : null}
          </React.Fragment>
        ))}
      </>
    );
  };

  useEffect(() => {
    if (periodPreset === "custom") return;
    const today = new Date();
    const end = today.toISOString().slice(0, 10);
    let startDate = new Date(today);
    if (periodPreset === "this_month") {
      startDate = new Date(today.getFullYear(), today.getMonth(), 1);
    } else if (periodPreset === "last_30") {
      startDate.setDate(startDate.getDate() - 30);
    } else if (periodPreset === "last_90") {
      startDate.setDate(startDate.getDate() - 90);
    }
    const start = startDate.toISOString().slice(0, 10);
    setDqsRangeFrom(start);
    setDqsRangeTo(end);
  }, [periodPreset]);

  const chartItems = useMemo(() => {
    const items = (dqsHistory || []).slice(-10);
    if (!items.length) return Array.from({ length: 10 }).map(() => ({ level: "INSUFFICIENT_DATA" }));
    return items;
  }, [dqsHistory]);

  const levelToHeight = (level: string) => {
    if (level === "STRONG") return "90%";
    if (level === "MODERATE") return "65%";
    if (level === "NEEDS_ATTENTION") return "45%";
    return "25%";
  };

  const levelCounts = useMemo(() => {
    return chartItems.reduce(
      (acc: Record<string, number>, item: any) => {
        const level = item.level || "INSUFFICIENT_DATA";
        acc[level] = (acc[level] || 0) + 1;
        return acc;
      },
      {}
    );
  }, [chartItems]);

  const playbookTargetContextId = useMemo(() => {
    const planning = contexts.find((ctx) => !ctx.is_completed);
    if (planning) return planning.id;
    return contexts[0]?.id ?? null;
  }, [contexts]);

  return (
    <section className={`dm-section dm-dashboard dm-dashboard-ref ${isReadOnly ? "dm-readonly-overview" : ""}`}>
      <div className="dm-dashboard-top">
        <div>
          <div className="dm-dashboard-title">{t("dashboard.hero.title")}</div>
          <div className="dm-dashboard-subtitle">{t("dashboard.hero.subtitle")}</div>
        </div>
        <div className="dm-dashboard-actions">
          <button
            type="button"
            className="dm-period-button"
            onClick={() => {
              const next =
                periodPreset === "this_month"
                  ? "last_30"
                  : periodPreset === "last_30"
                  ? "last_90"
                  : "this_month";
              setPeriodPreset(next);
            }}
          >
            {periodPreset === "this_month"
              ? t("dashboard.period.this_month")
              : periodPreset === "last_30"
              ? t("dashboard.period.last_30")
              : periodPreset === "last_90"
              ? t("dashboard.period.last_90")
              : t("dashboard.period.custom")}
          </button>
          <button
            type="button"
            className="dm-secondary-button"
            onClick={() => {
              if (!playbookTargetContextId) return;
              window.location.href = `/decision-memory/context/${playbookTargetContextId}#playbook`;
            }}
            disabled={!playbookTargetContextId}
            title={t("dashboard.playbook.cta.hint")}
          >
            {t("dashboard.playbook.cta")}
          </button>
          <button
            type="button"
            className="dm-primary-button dm-primary-button-contrast"
            onClick={() => {
              window.location.href = "/decision-memory/context/new";
            }}
            disabled={isReadOnly}
          >
            {t("contexts.create")}
          </button>
          <button
            type="button"
            className="dm-report-button"
            onClick={handleDownloadReport}
            disabled={pdfLoading}
            title={pdfAllowed === false ? t("dashboard.error.report.plan") : t("dashboard.report.button")}
            aria-label={t("dashboard.report.button")}
          >
            <svg viewBox="0 0 24 24" role="presentation">
              <path d="M12 4v10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
              <path d="M8 10l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
              <rect x="5" y="16" width="14" height="4" rx="2" stroke="currentColor" strokeWidth="1.4" fill="none"/>
            </svg>
            <span>{pdfLoading ? t("dashboard.report.prep") : t("dashboard.report.button")}</span>
          </button>
        </div>
      </div>
      {typeof document !== "undefined" && createPortal(
        <div className="dm-dashboard-search">
          <input
            className={`dm-search-input ${searchPulse ? "dm-search-pulse" : ""}`}
            placeholder={t("common.search")}
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                setSearchPulse(true);
                window.setTimeout(() => setSearchPulse(false), 520);
              }
            }}
          />
          <button
            type="button"
            className={`dm-search-button ${searchPulse ? "dm-search-pulse" : ""}`}
            onClick={() => {
              setSearchPulse(true);
              window.setTimeout(() => setSearchPulse(false), 520);
            }}
            aria-label={t("common.search")}
            title={t("common.search")}
          >
            <svg viewBox="0 0 24 24" role="presentation">
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6" fill="none" />
              <path d="M16.5 16.5L21 21" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>,
        document.getElementById("layout-header-slot") ?? document.body
      )}
      <div className="dm-sla-summary">
        <div className="dm-muted">{t("dashboard.sla.title")}</div>
        {slaSummaryLoading ? (
          <div className="dm-muted">{t("common.loading")}</div>
        ) : slaSummaryError ? (
          <div className="dm-error">{slaSummaryError}</div>
        ) : (
          <div className="dm-sla-summary-chips">
            <span className="dm-summary-chip dm-sla-chip dm-sla-overdue">
              {t("dashboard.sla.overdue").replace("{count}", String(slaSummary?.counts?.overdue ?? 0))}
            </span>
            <span className="dm-summary-chip dm-sla-chip dm-sla-due_soon">
              {t("dashboard.sla.due_soon").replace("{count}", String(slaSummary?.counts?.due_soon ?? 0))}
            </span>
            <span className="dm-summary-chip dm-sla-chip dm-sla-on_track">
              {t("dashboard.sla.on_track").replace("{count}", String(slaSummary?.counts?.on_track ?? 0))}
            </span>
          </div>
        )}
      </div>

      <div className="dm-kpi-grid dm-kpi-grid-ref">
        <div className="dm-kpi-card">
          <div className="dm-kpi-title">{t("contexts.title")}</div>
          <div className="dm-kpi-value">{contexts.length}</div>
          <div className="dm-muted">{t("contexts.layout.subtitle")}</div>
        </div>
        <div className="dm-kpi-card">
          <div className="dm-kpi-title">{t("debt.applied")}</div>
          <div className="dm-kpi-value">{statusCounts.APPLIED}</div>
          <div className="dm-muted">{t("debt.label")}</div>
        </div>
        <div className="dm-kpi-card">
          <div className="dm-kpi-title">{t("debt.evaluated")}</div>
          <div className="dm-kpi-value">{statusCounts.EVALUATED}</div>
          <div className="dm-muted">{t("history.layout.subtitle")}</div>
        </div>
        <div className="dm-kpi-card">
          <div className="dm-kpi-title">{t("patterns.title")}</div>
          <div className="dm-kpi-value">{patterns?.length ?? 0}</div>
          <div className="dm-muted">{t("patterns.layout.subtitle")}</div>
        </div>
      </div>

      <div className="dm-dashboard-grid dm-dashboard-grid-ref">
        <div className="dm-analytics-panel">
          <div className="dm-panel-title">{t("dashboard.health.title")}</div>
          <div className="dm-panel-subtitle">{t("dashboard.health.subtitle")}</div>
          <div className="dm-analytics-chart">
            <div className="dm-chart-bars">
              {chartItems.map((item, idx) => (
                <span
                  key={idx}
                  className={`dm-chart-bar dm-chart-bar-${(idx % 5) + 1}`}
                  style={{ height: levelToHeight(item.level || "INSUFFICIENT_DATA") }}
                />
              ))}
            </div>
            <div className="dm-chart-legend">
              <span className="dm-muted">{t("dqs.trend.subtitle")}</span>
              <div className="dm-legend-row">
                <span className="dm-chart-pill">
                  {t("dqs.level.strong")} · {levelCounts.STRONG || 0}
                </span>
                <span className="dm-chart-pill">
                  {t("dqs.level.moderate")} · {levelCounts.MODERATE || 0}
                </span>
                <span className="dm-chart-pill">
                  {t("dqs.level.needs")} · {levelCounts.NEEDS_ATTENTION || 0}
                </span>
              </div>
            </div>
          </div>
          <DQSCard
            dqs={dqs}
            loading={dqsLoading}
            error={dqsError}
            governanceActive={governanceActive}
            insightsLimited={insightsLimited}
          />
          <div className="dm-space-top">
            <DQSTrend
              items={dqsHistory}
              loading={dqsHistoryLoading}
              fromDate={dqsRangeFrom}
              toDate={dqsRangeTo}
              onRangeChange={(from, to) => {
                if (!isReadOnly) {
                  setDqsRangeFrom(from);
                  setDqsRangeTo(to);
                  setPeriodPreset("custom");
                }
              }}
            />
          </div>
        </div>

        <div className="dm-stat-grid">
          <div className="dm-panel">
            <div className="dm-panel-title">{t("debt.title")}</div>
            <DecisionDebtCard
              debt={debt}
              trend={debtTrend}
              loading={debtLoading || debtTrendLoading}
              error={debtError}
            />
          </div>
          <div className="dm-panel">
            <div className="dm-panel-title">{t("dashboard.attention.title")}</div>
            <div className="dm-panel-subtitle">{t("dashboard.attention.subtitle")}</div>
            {patternsLoading ? (
              <Card>
                <div className="dm-muted">{t("patterns.loading")}</div>
              </Card>
            ) : patternsError ? (
              <Card>
                <div className="dm-error">{t("common.error")} {patternsError}</div>
              </Card>
            ) : (
              <TopRiskSignalsList patterns={patterns} limit={3} />
            )}
          </div>
        </div>
      </div>

      {!isReadOnly ? (
        <div className="dm-panel dm-action-panel">
          <div className="dm-panel-title">{t("dashboard.action.title")}</div>
          <div className="dm-panel-subtitle">{t("dashboard.action.subtitle")}</div>
          <NextActionCard contextCount={contexts.length} statusCounts={statusCounts} />
        </div>
      ) : null}

      <div className="dm-panel dm-table-panel">
        <div className="dm-panel-title">{t("contexts.title")}</div>
        <div className="dm-panel-subtitle">{t("contexts.layout.subtitle")}</div>
        <div className="dm-table dm-table-compact dm-contexts-table">
          <div className="dm-table-header">
            {[t("contexts.table.title"), t("contexts.table.status"), t("contexts.table.date")].map((col) => (
              <div key={col} className="dm-table-cell">{col}</div>
            ))}
          </div>
          {(filteredContexts || []).slice(0, 6).map((ctx) => (
            <div
              key={ctx.id}
              className="dm-table-row"
              role="button"
              onClick={() => {
                window.location.href = `/decision-memory/context/${ctx.id}`;
              }}
            >
              <div className="dm-table-cell">
                {highlightText(ctx.title)}
                {ctx.description ? <div className="dm-muted">{highlightText(ctx.description)}</div> : null}
              </div>
              <div className="dm-table-cell">{ctx.is_completed ? t("contexts.status.completed") : t("contexts.status.planning")}</div>
              <div className="dm-table-cell">{ctx.date || "—"}</div>
            </div>
          ))}
          {filteredContexts.length === 0 && filteredDecisions.length === 0 ? (
            <div className="dm-table-empty">{t("contexts.empty.desc")}</div>
          ) : null}
        </div>
        {filteredDecisions.length ? (
          <div className="dm-mini-list dm-space-top">
            {filteredDecisions.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                className="dm-mini-item"
                onClick={() => {
                  window.location.href = `/decision-memory/history/${item.id}`;
                }}
              >
                <div className="dm-mini-title">{highlightText(item.title)}</div>
                <div className="dm-muted">{highlightText(item.category || "")}</div>
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {isDemoMode ? (
        <GuidedDemoPanel onExit={() => setIsDemoMode(false)} />
      ) : !patternsLoading &&
      !dqsHistoryLoading &&
      patterns.length === 0 &&
      dqsHistory.length === 0 ? (
        <Card>
          <EmptyState
            title={t("dashboard.empty.title")}
            description={t("dashboard.empty.subtitle")}
          />
          <div className="dm-space-top">
            <button
              type="button"
              className="dm-primary-button"
              onClick={() => {
                window.location.href = "/decision-memory/context/new";
              }}
              disabled={isReadOnly}
            >
              {t("dashboard.empty.create")}
            </button>
            {isReadOnly ? (
              <div className="dm-muted dm-space-top">
                {t("next.readonly")}
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}
    </section>
  );
}
