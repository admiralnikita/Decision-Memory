import React, { useEffect, useMemo, useState } from "react";
import {
  applyDecisionPlaybook,
  captureDecisions,
  getContext,
  listContextUsages,
  previewDecisionPlaybook,
  replicateDecisions,
  searchDecisions,
  simulateDecisions,
  updateDecisionUsage
} from "../api/endpoints";
import type { DNARecord, DNAUsage, Event } from "../api/types";
import { SectionHeader } from "../../components/SectionHeader";
import { Card } from "../../components/Card";
import { StatusBadge } from "../../components/StatusBadge";
import { EmptyState } from "../../components/EmptyState";
import { DecisionWarning } from "../../components/DecisionWarning";
import { useAuth } from "../auth/useAuth";
import { translateBackendMessage, useI18n } from "../i18n";
import { fetchTeamSettings } from "../../api/teamSettings";

type Explanation = {
  status?: string;
  score?: number;
  reasons?: Array<{ code: string; message: string }>;
  risk_flags?: Array<{ code: string; message: string }>;
};

type OutcomePlanDraft = {
  expected_outcome_metric: string;
  expected_outcome_target: string;
  expected_outcome_confidence: "LOW" | "MEDIUM" | "HIGH";
  outcome_review_date: string | null;
  saving?: boolean;
};

type OutcomeReviewDraft = {
  efficiency_score: string;
  outcome_status: "PENDING" | "SUCCESS" | "PARTIAL" | "FAILED";
  actual_outcome_summary: string;
  lessons_learned: string;
};

function parseContextId() {
  const match = window.location.pathname.match(/context\/(\d+)/);
  return match ? Number(match[1]) : null;
}

function parseContextType(description?: string | null) {
  if (!description) return null;
  const match = description.match(/Decision type:\s*([^\n]+)/i);
  return match ? match[1].trim() : null;
}

function renderExplanation(
  explanation: Explanation | string | undefined,
  t: (key: string) => string,
  hideDetails: boolean
) {
  if (!explanation) {
    return <div className="dm-muted">{t("context.explain.empty")}</div>;
  }
  if (typeof explanation === "string") {
    return <div className="dm-muted">{explanation}</div>;
  }
  return (
    <div className="dm-explanation">
      <div className="dm-muted">
        {t("context.explain.status")} {explanation.status ?? t("common.na")} · {t("context.explain.score")}{" "}
        {typeof explanation.score === "number" ? explanation.score.toFixed(2) : t("common.na")}
      </div>
      {!hideDetails && explanation.reasons?.length ? (
        <ul className="dm-list">
          {explanation.reasons.map((reason) => (
            <li key={reason.code}>{reason.message}</li>
          ))}
        </ul>
      ) : null}
      {!hideDetails && explanation.risk_flags?.length ? (
        <div className="dm-muted">
          {t("context.explain.flags")} {explanation.risk_flags.map((f) => f.code).join(", ")}
        </div>
      ) : null}
      {hideDetails ? <div className="dm-muted">{t("governance.viewer_limited")}</div> : null}
    </div>
  );
}

export function DecisionContextHeader({
  onLoaded
}: {
  onLoaded?: (title: string, description?: string) => void;
}) {
  const { t } = useI18n();
  const contextId = useMemo(() => parseContextId(), []);
  useEffect(() => {
    if (!contextId) return;
    getContext(contextId)
      .then((data) => {
        onLoaded?.(data.title, data.description);
      })
      .catch(() => {
        onLoaded?.(t("context.title"));
      });
  }, [contextId, onLoaded, t]);
  return null;
}

export function DecisionContext() {
  const { isGuest, isReadOnly } = useAuth();
  const { t } = useI18n();
  const contextId = useMemo(() => parseContextId(), []);
  const [context, setContext] = useState<Event | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [rawText, setRawText] = useState("");
  const [captureLoading, setCaptureLoading] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [capturedRecords, setCapturedRecords] = useState<DNARecord[]>([]);

  const [query, setQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<DNARecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const [applyLoading, setApplyLoading] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [appliedUsages, setAppliedUsages] = useState<DNAUsage[]>([]);
  const [scoreSaving, setScoreSaving] = useState<Record<number, boolean>>({});
  const [outcomePlanDrafts, setOutcomePlanDrafts] = useState<Record<number, OutcomePlanDraft>>({});
  const [outcomeReviewDrafts, setOutcomeReviewDrafts] = useState<Record<number, OutcomeReviewDraft>>({});
  const [simulateLoading, setSimulateLoading] = useState(false);
  const [simulateError, setSimulateError] = useState<string | null>(null);
  const [simulation, setSimulation] = useState<any>(null);
  const [playbookLoading, setPlaybookLoading] = useState(false);
  const [playbookError, setPlaybookError] = useState<string | null>(null);
  const [playbookApplyLoading, setPlaybookApplyLoading] = useState(false);
  const [playbookApplyError, setPlaybookApplyError] = useState<string | null>(null);
  const [playbook, setPlaybook] = useState<any | null>(null);
  const [hideInsightDetails, setHideInsightDetails] = useState(false);
  const [evaluationScaleMax, setEvaluationScaleMax] = useState(10);

  useEffect(() => {
    if (!contextId) {
      setError(t("context.error.invalid"));
      setLoading(false);
      return;
    }
    let mounted = true;
    getContext(contextId)
      .then((data) => {
        if (!mounted) return;
        setContext(data);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("context.error.load");
        setError(translateBackendMessage(raw, t));
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [contextId]);

  useEffect(() => {
    if (loading || error) return;
    if (window.location.hash !== "#playbook") return;
    const timer = window.setTimeout(() => {
      const section = document.getElementById("playbook");
      if (section) {
        section.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [loading, error]);

  useEffect(() => {
    let mounted = true;
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setHideInsightDetails(false);
      return () => {
        mounted = false;
      };
    }
    fetchTeamSettings(teamId)
      .then((settings) => {
        if (!mounted) return;
        const governanceOn = !!settings?.governance_enabled;
        const executiveOnly = !!settings?.executive_only_insights;
        setEvaluationScaleMax(settings?.evaluation_scale_max || 10);
        setHideInsightDetails(governanceOn && executiveOnly && isReadOnly);
      })
      .catch(() => {
        if (!mounted) return;
        setEvaluationScaleMax(10);
        setHideInsightDetails(false);
      });
    return () => {
      mounted = false;
    };
  }, [isReadOnly]);

  const recommendedIds = useMemo(() => {
    if (!playbook?.steps?.length) return new Set<number>();
    return new Set<number>(
      playbook.steps
        .map((step: any) => Number(step.dna_record_id))
        .filter((value: number) => Number.isFinite(value))
    );
  }, [playbook]);

  const hasPlaybookContext = useMemo(() => {
    const rawDescription = context?.description || "";
    const descriptionWithoutType = rawDescription.replace(/Decision type:\s*[^\n]+\n*/i, "").trim();
    const hasDescription = descriptionWithoutType.length >= 30;
    const hasScale = Number(context?.attendees_count || 0) >= 10;
    const hasFormat = Boolean(context?.event_format);
    return hasDescription && hasScale && hasFormat;
  }, [context]);

  function syncUsageState(usages: DNAUsage[]) {
    setAppliedUsages(usages);
    const nextPlanDrafts: Record<number, OutcomePlanDraft> = {};
    const nextReviewDrafts: Record<number, OutcomeReviewDraft> = {};
    usages.forEach((usage) => {
      nextPlanDrafts[usage.id] = {
        expected_outcome_metric: usage.expected_outcome_metric || "",
        expected_outcome_target: usage.expected_outcome_target || "",
        expected_outcome_confidence: usage.expected_outcome_confidence || "MEDIUM",
        outcome_review_date: usage.outcome_review_date || null,
      };
      nextReviewDrafts[usage.id] = {
        efficiency_score: usage.efficiency_score ? String(usage.efficiency_score) : "",
        outcome_status: usage.outcome_status || "PENDING",
        actual_outcome_summary: usage.actual_outcome_summary || "",
        lessons_learned: usage.lessons_learned || "",
      };
    });
    setOutcomePlanDrafts(nextPlanDrafts);
    setOutcomeReviewDrafts(nextReviewDrafts);
  }

  useEffect(() => {
    if (!contextId) return;
    let mounted = true;
    listContextUsages(contextId)
      .then((data) => {
        if (!mounted) return;
        syncUsageState(data.usages || []);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [contextId]);

  async function fetchPlaybookPreview(silent = false) {
    if (!contextId) return;
    if (!silent) {
      setPlaybookLoading(true);
    }
    setPlaybookError(null);
    try {
      const data = await previewDecisionPlaybook(contextId, 6);
      setPlaybook(data);
    } catch (err) {
      const raw = (err as Error).message || t("context.playbook.error.preview");
      setPlaybookError(translateBackendMessage(raw, t));
    } finally {
      if (!silent) {
        setPlaybookLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!contextId || loading || error) return;
    if (!hasPlaybookContext) {
      setPlaybook(null);
      return;
    }
    fetchPlaybookPreview(true);
  }, [contextId, loading, error, hasPlaybookContext]);

  async function handleCapture() {
    if (isGuest) {
      setCaptureError(t("context.error.guest"));
      return;
    }
    if (!contextId || !rawText.trim()) return;
    setCaptureLoading(true);
    setCaptureError(null);
    try {
      const data = await captureDecisions(contextId, rawText.trim());
      setCapturedRecords(data.records);
    } catch (err) {
      const raw = (err as Error).message || t("context.error.capture");
      setCaptureError(translateBackendMessage(raw, t));
    } finally {
      setCaptureLoading(false);
    }
  }

  async function handleSearch() {
    if (!contextId) return;
    setSearchLoading(true);
    setSearchError(null);
    try {
      const data = await searchDecisions(contextId, query.trim() || undefined);
      setSearchResults(data.results);
    } catch (err) {
      const raw = (err as Error).message || t("context.error.search");
      setSearchError(translateBackendMessage(raw, t));
    } finally {
      setSearchLoading(false);
    }
  }

  async function handleApply() {
    if (isGuest) {
      setApplyError(t("context.error.guest"));
      return;
    }
    if (!contextId || selectedIds.size === 0) return;
    setApplyLoading(true);
    setApplyError(null);
    try {
      const data = await replicateDecisions(contextId, Array.from(selectedIds));
      syncUsageState(data.usages || []);
    } catch (err) {
      const raw = (err as Error).message || t("context.error.apply");
      setApplyError(translateBackendMessage(raw, t));
    } finally {
      setApplyLoading(false);
    }
  }

  async function handleSimulate() {
    if (!contextId) return;
    setSimulateLoading(true);
    setSimulateError(null);
    try {
      const data = await simulateDecisions(contextId);
      setSimulation(data);
    } catch (err) {
      const raw = (err as Error).message || t("context.error.simulate");
      setSimulateError(translateBackendMessage(raw, t));
    } finally {
      setSimulateLoading(false);
    }
  }

  async function handlePreviewPlaybook() {
    await fetchPlaybookPreview(false);
  }

  async function handleApplyPlaybook() {
    if (isGuest) {
      setPlaybookApplyError(t("context.error.guest"));
      return;
    }
    if (isReadOnly) {
      setPlaybookApplyError(t("context.readonly"));
      return;
    }
    if (!contextId) return;
    setPlaybookApplyLoading(true);
    setPlaybookApplyError(null);
    try {
      const ids =
        playbook?.steps?.map((step: any) => Number(step.dna_record_id)).filter((id: number) => !!id) ?? [];
      const data = await applyDecisionPlaybook(contextId, ids.length ? ids : undefined);
      syncUsageState(data.usages || []);
    } catch (err) {
      const raw = (err as Error).message || t("context.playbook.error.apply");
      setPlaybookApplyError(translateBackendMessage(raw, t));
    } finally {
      setPlaybookApplyLoading(false);
    }
  }

  async function handleSaveScore(usageId: number) {
    if (isGuest) {
      setApplyError(t("context.error.guest"));
      return;
    }
    const draft = outcomeReviewDrafts[usageId];
    const rawScore = draft?.efficiency_score ?? "";
    const score = Number(rawScore);
    if (!Number.isInteger(score) || score < 1 || score > evaluationScaleMax) return;
    setScoreSaving((prev) => ({ ...prev, [usageId]: true }));
    try {
      const updated = await updateDecisionUsage(usageId, {
        efficiency_score: score,
        outcome_status: draft?.outcome_status || "PENDING",
        actual_outcome_summary: draft?.actual_outcome_summary || "",
        lessons_learned: draft?.lessons_learned || "",
      });
      setAppliedUsages((prev) =>
        prev.map((item) => (item.id === usageId ? updated : item))
      );
      setOutcomeReviewDrafts((prev) => ({
        ...prev,
        [usageId]: {
          efficiency_score: updated.efficiency_score ? String(updated.efficiency_score) : "",
          outcome_status: updated.outcome_status || "PENDING",
          actual_outcome_summary: updated.actual_outcome_summary || "",
          lessons_learned: updated.lessons_learned || "",
        },
      }));
    } catch (err) {
      const raw = (err as Error).message || t("context.error.save");
      setApplyError(translateBackendMessage(raw, t));
    } finally {
      setScoreSaving((prev) => ({ ...prev, [usageId]: false }));
    }
  }

  async function handleSaveOutcomePlan(usageId: number) {
    if (isGuest) {
      setApplyError(t("context.error.guest"));
      return;
    }
    const draft = outcomePlanDrafts[usageId];
    if (!draft) return;
    setOutcomePlanDrafts((prev) => ({
      ...prev,
      [usageId]: { ...draft, saving: true },
    }));
    try {
      const updated = await updateDecisionUsage(usageId, {
        expected_outcome_metric: draft.expected_outcome_metric,
        expected_outcome_target: draft.expected_outcome_target,
        expected_outcome_confidence: draft.expected_outcome_confidence,
        outcome_review_date: draft.outcome_review_date || null,
      });
      setAppliedUsages((prev) => prev.map((item) => (item.id === usageId ? updated : item)));
      setOutcomePlanDrafts((prev) => ({
        ...prev,
        [usageId]: {
          expected_outcome_metric: updated.expected_outcome_metric || "",
          expected_outcome_target: updated.expected_outcome_target || "",
          expected_outcome_confidence: updated.expected_outcome_confidence || "MEDIUM",
          outcome_review_date: updated.outcome_review_date || null,
          saving: false,
        },
      }));
    } catch (err) {
      const raw = (err as Error).message || t("context.outcome.plan.error");
      setApplyError(translateBackendMessage(raw, t));
      setOutcomePlanDrafts((prev) => ({
        ...prev,
        [usageId]: { ...draft, saving: false },
      }));
    }
  }

  if (loading) {
    return <div className="dm-muted">{t("context.loading")}</div>;
  }

  if (error) {
    return <div className="dm-error">{t("common.error")} {error}</div>;
  }

  return (
    <section className="dm-section">
      <SectionHeader
        title={context?.title ?? t("context.title")}
        subtitle={context?.description ?? t("context.subtitle")}
      />
      <Card>
        <div className="dm-card-row">
          <div>
            <div className="dm-muted">{t("context.meta.type")}</div>
            <div>{context?.event_type ?? parseContextType(context?.description) ?? "—"}</div>
          </div>
          <div>
            <div className="dm-muted">{t("context.meta.status")}</div>
            <StatusBadge status={context?.is_completed ? "COMPLETED" : "PLANNING"} />
          </div>
          <div>
            <div className="dm-muted">{t("context.meta.date")}</div>
            <div>{context?.date ?? "—"}</div>
          </div>
        </div>
      </Card>
      <div className="dm-context-guide dm-space-top">
        <div className="dm-muted">{t("context.guide.line1")}</div>
        <div className="dm-muted">{t("context.guide.line2")}</div>
        <div className="dm-muted">{t("context.guide.line3")}</div>
      </div>
      {playbook?.steps?.length ? (
        <Card className="dm-playbook-auto-banner dm-space-top">
          <div className="dm-card-row">
            <div>
              <div className="dm-card-title">{t("context.playbook.auto.title")}</div>
              <div className="dm-muted">
                {t("context.playbook.auto.subtitle").replace("{count}", String(playbook.steps.length))}
              </div>
            </div>
            <button
              className="dm-primary-button"
              type="button"
              onClick={handleApplyPlaybook}
              disabled={isGuest || isReadOnly || playbookApplyLoading}
              data-loading={playbookApplyLoading ? "true" : "false"}
            >
              {playbookApplyLoading ? t("context.playbook.applying") : t("context.playbook.auto.button")}
            </button>
          </div>
        </Card>
      ) : null}

      <div className="dm-space-top">
        <SectionHeader
          title={t("context.postmortem.title")}
          subtitle={t("context.postmortem.subtitle")}
        />
        <Card>
          <textarea
            className="dm-textarea"
            value={rawText}
            onChange={(event) => setRawText(event.target.value)}
            rows={6}
            placeholder={t("context.postmortem.placeholder")}
            disabled={isGuest || isReadOnly}
          />
          <div className="dm-toolbar">
            <button
              className="dm-primary-button"
              type="button"
              onClick={handleCapture}
              disabled={isGuest || isReadOnly || captureLoading || !rawText.trim()}
              data-loading={captureLoading ? "true" : "false"}
            >
              {captureLoading ? t("context.postmortem.loading") : t("context.postmortem.button")}
            </button>
            {isGuest ? (
              <span className="dm-muted">{t("context.error.guest")}</span>
            ) : isReadOnly ? (
              <span className="dm-muted">{t("context.readonly")}</span>
            ) : null}
            {captureError ? <span className="dm-error">{captureError}</span> : null}
          </div>
          {capturedRecords.length ? (
            <div className="dm-grid dm-grid-2 dm-space-top">
              {capturedRecords.map((record) => (
                <Card key={record.id}>
                  <div className="dm-card-title">{record.title}</div>
                  <div className="dm-muted">{record.category}</div>
                  <div className="dm-muted">{record.impact_metric}</div>
                </Card>
              ))}
            </div>
          ) : null}
        </Card>
      </div>

      <div className="dm-space-top">
        <SectionHeader
          title={t("context.search.title")}
          subtitle={t("context.search.subtitle")}
        />
        <Card>
          <div className="dm-toolbar">
            <input
              className="dm-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("context.search.placeholder")}
            />
            <button
              className="dm-primary-button"
              type="button"
              onClick={handleSearch}
              disabled={searchLoading || isReadOnly}
              data-loading={searchLoading ? "true" : "false"}
            >
              {searchLoading ? t("context.search.loading") : t("context.search.button")}
            </button>
          </div>
          {searchError ? <div className="dm-error">{searchError}</div> : null}
          {searchResults.length ? (
            <div className="dm-grid dm-grid-2 dm-space-top">
              {searchResults.map((record) => (
                <Card key={record.id} className="dm-selectable">
                  <label className="dm-checkbox-row">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(record.id)}
                      onChange={() => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(record.id)) {
                            next.delete(record.id);
                          } else {
                            next.add(record.id);
                          }
                          return next;
                        });
                      }}
                    />
                    <span>
                      <strong>{record.title}</strong>
                    </span>
                  </label>
                  <div className="dm-muted">{record.category}</div>
                  <div className="dm-muted">{record.impact_metric}</div>
                  {(typeof record.outcome_success_rate === "number" || record.outcome_reviewed_count) ? (
                    <div className="dm-muted">
                      {t("context.outcome.signal").replace(
                        "{value}",
                        typeof record.outcome_success_rate === "number"
                          ? `${record.outcome_success_rate}%`
                          : t("context.outcome.pending")
                      ).replace("{count}", String(record.outcome_reviewed_count || 0))}
                    </div>
                  ) : null}
                  {recommendedIds.has(record.id) ? (
                    <div className="dm-playbook-recommended-chip">{t("context.playbook.recommended")}</div>
                  ) : null}
                  {renderExplanation((record as any).explanation, t, hideInsightDetails)}
                  {(record as any).warning_message ? (
                    <div className="dm-warning-inline">{(record as any).warning_message}</div>
                  ) : null}
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState
              title={t("context.search.empty.title")}
              description={t("context.search.empty.subtitle")}
            />
          )}
        </Card>
      </div>

      <div id="playbook" className="dm-space-top">
        <SectionHeader
          title={t("context.playbook.title")}
          subtitle={t("context.playbook.subtitle")}
        />
        <Card className="dm-playbook-card">
          <div className="dm-toolbar">
            <button
              className="dm-secondary-button"
              type="button"
              onClick={handlePreviewPlaybook}
              disabled={playbookLoading || !hasPlaybookContext}
              data-loading={playbookLoading ? "true" : "false"}
            >
              {playbookLoading ? t("context.playbook.loading") : t("context.playbook.preview")}
            </button>
            <button
              className="dm-primary-button"
              type="button"
              onClick={handleApplyPlaybook}
              disabled={isGuest || isReadOnly || playbookApplyLoading || !(playbook?.steps?.length) || !hasPlaybookContext}
              data-loading={playbookApplyLoading ? "true" : "false"}
            >
              {playbookApplyLoading ? t("context.playbook.applying") : t("context.playbook.apply")}
            </button>
            {playbookError ? <span className="dm-error">{playbookError}</span> : null}
            {playbookApplyError ? <span className="dm-error">{playbookApplyError}</span> : null}
          </div>
          {!hasPlaybookContext ? (
            <div className="dm-muted dm-space-top">{t("context.playbook.needs_context")}</div>
          ) : null}

          {playbook?.steps?.length ? (
            <div className="dm-playbook-steps dm-space-top">
              {playbook.steps.map((step: any) => (
                <div key={step.dna_record_id} className="dm-playbook-step">
                  <div className="dm-playbook-step-index">{step.step}</div>
                  <div className="dm-playbook-step-main">
                    <div className="dm-card-row">
                      <div className="dm-card-title">{step.title}</div>
                      <StatusBadge status={step.risk_status === "RISKY" ? "RISKY" : "NEUTRAL"} />
                    </div>
                    <div className="dm-muted">{step.action}</div>
                    <div className="dm-muted">
                      {t("context.playbook.based_on")} {step.based_on?.impact_metric ?? t("common.na")}
                    </div>
                    {step.warning_message ? (
                      <div className="dm-warning-inline">{step.warning_message}</div>
                    ) : null}
                  </div>
                </div>
              ))}
              {playbook?.risk_watchlist?.length ? (
                <div className="dm-playbook-watchlist">
                  <div className="dm-muted dm-playbook-watchlist-title">{t("context.playbook.watchlist")}</div>
                  <div className="dm-playbook-watchlist-grid">
                    {playbook.risk_watchlist.map((item: any, index: number) => (
                      <span key={`${item.pattern}-${index}`} className="dm-playbook-watchlist-chip">
                        {item.pattern} · {item.trend}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <EmptyState
              title={t("context.playbook.empty.title")}
              description={t("context.playbook.empty.subtitle")}
            />
          )}
        </Card>
      </div>

      <div className="dm-space-top">
        <SectionHeader
          title={t("context.apply.title")}
          subtitle={t("context.apply.subtitle")}
        />
        <Card>
          <div className="dm-toolbar">
            <button
              className="dm-primary-button"
              type="button"
              onClick={handleApply}
              disabled={isGuest || isReadOnly || applyLoading || selectedIds.size === 0}
              data-loading={applyLoading ? "true" : "false"}
            >
              {applyLoading ? t("context.apply.loading") : t("context.apply.button")}
            </button>
            {isGuest ? (
              <span className="dm-muted">{t("context.error.guest")}</span>
            ) : isReadOnly ? (
              <span className="dm-muted">{t("context.readonly")}</span>
            ) : null}
            {applyError ? <span className="dm-error">{applyError}</span> : null}
          </div>
          {appliedUsages.length ? (
            <div className="dm-grid dm-grid-2 dm-space-top">
              {appliedUsages.map((usage) => (
                <Card key={usage.id}>
                  <div className="dm-card-title">{usage.dna_record_title}</div>
                  <div className="dm-muted">{usage.original_impact}</div>
                  <div className="dm-muted">{usage.adaptation_notes}</div>
                  <div className="dm-space-top">
                    <div className="dm-card-title">{t("context.outcome.plan.title")}</div>
                    <div className="dm-muted">{t("context.outcome.plan.subtitle")}</div>
                    <div className="dm-grid dm-grid-2 dm-space-top-sm">
                      <input
                        className="dm-input"
                        value={outcomePlanDrafts[usage.id]?.expected_outcome_metric ?? ""}
                        onChange={(event) =>
                          setOutcomePlanDrafts((prev) => ({
                            ...prev,
                            [usage.id]: {
                              ...(prev[usage.id] || {
                                expected_outcome_metric: "",
                                expected_outcome_target: "",
                                expected_outcome_confidence: "MEDIUM",
                                outcome_review_date: null,
                              }),
                              expected_outcome_metric: event.target.value,
                            },
                          }))
                        }
                        placeholder={t("context.outcome.plan.metric")}
                        disabled={isGuest || isReadOnly || outcomePlanDrafts[usage.id]?.saving}
                      />
                      <input
                        className="dm-input"
                        value={outcomePlanDrafts[usage.id]?.expected_outcome_target ?? ""}
                        onChange={(event) =>
                          setOutcomePlanDrafts((prev) => ({
                            ...prev,
                            [usage.id]: {
                              ...(prev[usage.id] || {
                                expected_outcome_metric: "",
                                expected_outcome_target: "",
                                expected_outcome_confidence: "MEDIUM",
                                outcome_review_date: null,
                              }),
                              expected_outcome_target: event.target.value,
                            },
                          }))
                        }
                        placeholder={t("context.outcome.plan.target")}
                        disabled={isGuest || isReadOnly || outcomePlanDrafts[usage.id]?.saving}
                      />
                      <select
                        className="dm-input"
                        value={outcomePlanDrafts[usage.id]?.expected_outcome_confidence ?? "MEDIUM"}
                        onChange={(event) =>
                          setOutcomePlanDrafts((prev) => ({
                            ...prev,
                            [usage.id]: {
                              ...(prev[usage.id] || {
                                expected_outcome_metric: "",
                                expected_outcome_target: "",
                                expected_outcome_confidence: "MEDIUM",
                                outcome_review_date: null,
                              }),
                              expected_outcome_confidence: event.target.value as "LOW" | "MEDIUM" | "HIGH",
                            },
                          }))
                        }
                        disabled={isGuest || isReadOnly || outcomePlanDrafts[usage.id]?.saving}
                      >
                        <option value="LOW">{t("context.outcome.confidence.low")}</option>
                        <option value="MEDIUM">{t("context.outcome.confidence.medium")}</option>
                        <option value="HIGH">{t("context.outcome.confidence.high")}</option>
                      </select>
                      <input
                        className="dm-input"
                        type="date"
                        value={outcomePlanDrafts[usage.id]?.outcome_review_date ?? ""}
                        onChange={(event) =>
                          setOutcomePlanDrafts((prev) => ({
                            ...prev,
                            [usage.id]: {
                              ...(prev[usage.id] || {
                                expected_outcome_metric: "",
                                expected_outcome_target: "",
                                expected_outcome_confidence: "MEDIUM",
                                outcome_review_date: null,
                              }),
                              outcome_review_date: event.target.value || null,
                            },
                          }))
                        }
                        disabled={isGuest || isReadOnly || outcomePlanDrafts[usage.id]?.saving}
                      />
                    </div>
                    <div className="dm-toolbar dm-space-top-sm">
                      <button
                        className="dm-secondary-button"
                        type="button"
                        onClick={() => handleSaveOutcomePlan(usage.id)}
                        disabled={isGuest || isReadOnly || outcomePlanDrafts[usage.id]?.saving}
                        data-loading={outcomePlanDrafts[usage.id]?.saving ? "true" : "false"}
                      >
                        {outcomePlanDrafts[usage.id]?.saving ? t("context.outcome.plan.saving") : t("context.outcome.plan.button")}
                      </button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState
              title={t("context.apply.empty.title")}
              description={t("context.apply.empty.subtitle")}
            />
          )}
        </Card>
      </div>

      <div className="dm-space-top">
        <SectionHeader
          title={t("context.simulate.title")}
          subtitle={t("context.simulate.subtitle")}
        />
        <Card>
          <div className="dm-toolbar">
            <button
              className="dm-primary-button"
              type="button"
              onClick={handleSimulate}
              disabled={simulateLoading || isReadOnly}
              data-loading={simulateLoading ? "true" : "false"}
            >
              {simulateLoading ? t("context.simulate.loading") : t("context.simulate.button")}
            </button>
            <button
              className="dm-primary-button"
              type="button"
              onClick={() => {
                if (!contextId) return;
                window.location.href = `/api/events/${contextId}/report/decision.pdf`;
              }}
              disabled={isReadOnly}
            >
              {t("context.report.button")}
            </button>
            {simulateError ? <span className="dm-error">{simulateError}</span> : null}
          </div>

          {simulation?.options?.length ? (
            <div className="dm-grid dm-grid-2 dm-space-top">
              {simulation.options.map((option: any) => (
                <Card key={option.label} className={option.label === simulation.winner?.label ? "dm-winner" : ""}>
                  <div className="dm-card-row">
                    <div className="dm-card-metric">{option.label}</div>
                    <StatusBadge status={option.label === simulation.winner?.label ? "RECOMMENDED" : "NEUTRAL"} />
                  </div>
                  <div className="dm-muted">
                    {t("context.simulate.score").replace("{score}", String(option.score?.toFixed?.(2) ?? option.score))}
                  </div>
                  <div className="dm-muted">
                    {t("context.simulate.risky").replace("{count}", String(option.risky_count ?? 0))}
                  </div>
                </Card>
              ))}
            </div>
          ) : simulation?.ranked_groups?.length ? (
            <div className="dm-grid dm-grid-2 dm-space-top">
              {simulation.ranked_groups.map((group: any) => (
                <Card key={group.label} className={group.label === simulation.winner?.label ? "dm-winner" : ""}>
                  <div className="dm-card-row">
                    <div className="dm-card-metric">{group.label}</div>
                    <StatusBadge status={group.group_status ?? "NEUTRAL"} />
                  </div>
                  <div className="dm-muted">
                    {t("context.simulate.score").replace("{score}", String(group.group_score?.toFixed?.(2) ?? group.score))}
                  </div>
                  <div className="dm-muted">
                    {t("context.simulate.risky").replace("{count}", String(group.risky_count ?? 0))}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState
              title={t("context.simulate.empty.title")}
              description={t("context.simulate.empty.subtitle")}
            />
          )}

          {(() => {
            const riskyTotal =
              simulation?.options?.reduce((sum: number, item: any) => sum + (item.risky_count || 0), 0) ??
              simulation?.ranked_groups?.reduce((sum: number, item: any) => sum + (item.risky_count || 0), 0) ??
              0;
            if (riskyTotal > 0) {
              return (
                <DecisionWarning
                  title={t("context.risk.title")}
                  pastDecisionTitle={t("context.risk.count").replace("{count}", String(riskyTotal))}
                  impactMetric={t("context.risk.metric")}
                />
              );
            }
            return null;
          })()}
        </Card>
      </div>

      <div className="dm-space-top">
        <SectionHeader
          title={t("context.evaluate.title")}
          subtitle={t("context.evaluate.subtitle")}
        />
        <Card>
          {appliedUsages.length ? (
            <div className="dm-grid dm-grid-2">
              {appliedUsages.map((usage) => (
                <Card key={`score-${usage.id}`}>
                  <div className="dm-card-title">{usage.dna_record_title}</div>
                  <div className="dm-muted">{usage.adaptation_notes}</div>
                  <div className="dm-space-top">
                    <div className="dm-card-title">{t("context.outcome.review.title")}</div>
                    <div className="dm-muted">{t("context.outcome.review.subtitle")}</div>
                  </div>
                  <div className="dm-grid dm-grid-2 dm-space-top-sm">
                    <input
                      className="dm-input"
                      type="number"
                      min={1}
                      max={evaluationScaleMax}
                      value={outcomeReviewDrafts[usage.id]?.efficiency_score ?? ""}
                      onChange={(event) =>
                        setOutcomeReviewDrafts((prev) => ({
                          ...prev,
                          [usage.id]: {
                            ...(prev[usage.id] || {
                              efficiency_score: "",
                              outcome_status: "PENDING",
                              actual_outcome_summary: "",
                              lessons_learned: "",
                            }),
                            efficiency_score: event.target.value,
                          },
                        }))
                      }
                      placeholder={t("context.evaluate.placeholder")}
                      disabled={isGuest || isReadOnly}
                    />
                    <select
                      className="dm-input"
                      value={outcomeReviewDrafts[usage.id]?.outcome_status ?? "PENDING"}
                      onChange={(event) =>
                        setOutcomeReviewDrafts((prev) => ({
                          ...prev,
                          [usage.id]: {
                            ...(prev[usage.id] || {
                              efficiency_score: "",
                              outcome_status: "PENDING",
                              actual_outcome_summary: "",
                              lessons_learned: "",
                            }),
                            outcome_status: event.target.value as "PENDING" | "SUCCESS" | "PARTIAL" | "FAILED",
                          },
                        }))
                      }
                      disabled={isGuest || isReadOnly || usage.status === "DRAFT"}
                    >
                      <option value="PENDING">{t("context.outcome.status.pending")}</option>
                      <option value="SUCCESS">{t("context.outcome.status.success")}</option>
                      <option value="PARTIAL">{t("context.outcome.status.partial")}</option>
                      <option value="FAILED">{t("context.outcome.status.failed")}</option>
                    </select>
                  </div>
                  <div className="dm-grid dm-grid-2 dm-space-top-sm">
                    <textarea
                      className="dm-textarea"
                      value={outcomeReviewDrafts[usage.id]?.actual_outcome_summary ?? ""}
                      onChange={(event) =>
                        setOutcomeReviewDrafts((prev) => ({
                          ...prev,
                          [usage.id]: {
                            ...(prev[usage.id] || {
                              efficiency_score: "",
                              outcome_status: "PENDING",
                              actual_outcome_summary: "",
                              lessons_learned: "",
                            }),
                            actual_outcome_summary: event.target.value,
                          },
                        }))
                      }
                      placeholder={t("context.outcome.review.actual")}
                      disabled={isGuest || isReadOnly || usage.status === "DRAFT"}
                    />
                    <textarea
                      className="dm-textarea"
                      value={outcomeReviewDrafts[usage.id]?.lessons_learned ?? ""}
                      onChange={(event) =>
                        setOutcomeReviewDrafts((prev) => ({
                          ...prev,
                          [usage.id]: {
                            ...(prev[usage.id] || {
                              efficiency_score: "",
                              outcome_status: "PENDING",
                              actual_outcome_summary: "",
                              lessons_learned: "",
                            }),
                            lessons_learned: event.target.value,
                          },
                        }))
                      }
                      placeholder={t("context.outcome.review.lessons")}
                      disabled={isGuest || isReadOnly || usage.status === "DRAFT"}
                    />
                  </div>
                  <div className="dm-toolbar dm-space-top-sm">
                    <button
                      className="dm-primary-button"
                      type="button"
                      onClick={() => handleSaveScore(usage.id)}
                      disabled={isGuest || isReadOnly || usage.status === "DRAFT" || scoreSaving[usage.id]}
                      data-loading={scoreSaving[usage.id] ? "true" : "false"}
                    >
                      {scoreSaving[usage.id] ? t("context.evaluate.saving") : t("context.outcome.review.button")}
                    </button>
                    {isGuest ? (
                      <span className="dm-muted">{t("context.error.guest")}</span>
                    ) : isReadOnly ? (
                      <span className="dm-muted">{t("context.readonly")}</span>
                    ) : usage.status === "DRAFT" ? (
                      <span className="dm-muted">{t("context.outcome.review.draft")}</span>
                    ) : null}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <EmptyState
              title={t("context.evaluate.empty.title")}
              description={t("context.evaluate.empty.subtitle")}
            />
          )}
        </Card>
      </div>
    </section>
  );
}
