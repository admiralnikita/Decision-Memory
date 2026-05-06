import React, { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/Card";
import { SectionHeader } from "../../components/SectionHeader";
import { StatusBadge } from "../../components/StatusBadge";
import { EmptyState } from "../../components/EmptyState";
import {
  fetchReviewInbox,
  listTeamMembers,
  updateDecisionScore,
  updateDecisionSla,
  type ReviewInboxItem,
} from "../api/endpoints";
import { translateBackendMessage, useI18n } from "../i18n";

type Member = {
  user_id: number;
  email: string;
  status: string;
  last_seen: string | null;
};

type SlaDraft = {
  owner: number | null;
  due_at: string | null;
  saving?: boolean;
};

export function ReviewInbox() {
  const { t } = useI18n();
  const [items, setItems] = useState<ReviewInboxItem[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [summary, setSummary] = useState({
    total: 0,
    high: 0,
    medium: 0,
    low: 0,
    overdue: 0,
    unassigned: 0,
    risky: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "high" | "overdue" | "risky" | "unassigned">("all");
  const [query, setQuery] = useState("");
  const [slaDrafts, setSlaDrafts] = useState<Record<number, SlaDraft>>({});
  const [scoreDrafts, setScoreDrafts] = useState<Record<number, string>>({});
  const [savingScoreId, setSavingScoreId] = useState<number | null>(null);
  const teamRole = localStorage.getItem("team_role") || "OWNER";
  const canManage = teamRole === "OWNER";
  const evaluationScaleMax = 10;

  const applyInboxPayload = (data: { items?: ReviewInboxItem[]; summary?: typeof summary }) => {
    const nextItems = data?.items || [];
    setItems(nextItems);
    setSummary(
      data?.summary || {
        total: 0,
        high: 0,
        medium: 0,
        low: 0,
        overdue: 0,
        unassigned: 0,
        risky: 0,
      }
    );
    const nextSlaDrafts: Record<number, SlaDraft> = {};
    nextItems.forEach((item) => {
      nextSlaDrafts[item.usage_id] = {
        owner: item.owner_id,
        due_at: item.due_at,
      };
    });
    setSlaDrafts(nextSlaDrafts);
  };

  const refreshInbox = async (teamId: string, keepLoading = false) => {
    if (keepLoading) {
      setLoading(true);
    }
    try {
      const data = await fetchReviewInbox(teamId);
      applyInboxPayload(data);
      setError(null);
    } catch (err) {
      const raw = (err as Error).message || t("review.error.load");
      setError(translateBackendMessage(raw, t));
    } finally {
      if (keepLoading) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    let mounted = true;
    const teamId = localStorage.getItem("active_team_id");
    if (!teamId) {
      setError(t("review.error.team"));
      setLoading(false);
      return () => {
        mounted = false;
      };
    }
    listTeamMembers(teamId)
      .then((data) => {
        if (!mounted) return;
        setMembers(data?.results || []);
      })
      .catch(() => {
        if (!mounted) return;
        setMembers([]);
      });
    fetchReviewInbox(teamId)
      .then((data) => {
        if (!mounted) return;
        applyInboxPayload(data);
        setError(null);
      })
      .catch((err) => {
        if (!mounted) return;
        const raw = (err as Error).message || t("review.error.load");
        setError(translateBackendMessage(raw, t));
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [t]);

  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const filteredByStatus =
      filter === "high"
        ? items.filter((item) => item.urgency === "HIGH")
        : filter === "overdue"
          ? items.filter((item) => item.priority_code === "OVERDUE")
          : filter === "risky"
            ? items.filter((item) => item.priority_code === "RISKY_REUSE")
            : filter === "unassigned"
              ? items.filter((item) => item.priority_code === "UNASSIGNED")
              : items;
    if (!normalizedQuery) {
      return filteredByStatus;
    }
    return filteredByStatus.filter((item) => {
      const haystack = [
        item.decision_title,
        item.context_title,
        item.category,
        item.owner_name,
        item.priority_code,
        item.recommended_action,
        item.expected_outcome_metric,
        item.expected_outcome_target,
        ...(item.reasons || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [filter, items, query]);

  return (
    <section className="dm-section">
      <SectionHeader title={t("review.title")} subtitle={t("review.subtitle")} />
      <div className="dm-notify-hero">
        <div className="dm-notify-hero-main">
          <div className="dm-notify-hero-title">{t("review.hero.title")}</div>
          <div className="dm-notify-hero-subtitle">{t("review.hero.subtitle")}</div>
        </div>
        <div className="dm-notify-hero-stats">
          <div className="dm-notify-stat">
            <span>{t("review.count.total")}</span>
            <strong>{summary.total}</strong>
          </div>
          <div className="dm-notify-stat">
            <span>{t("review.count.high")}</span>
            <strong>{summary.high}</strong>
          </div>
          <div className="dm-notify-stat">
            <span>{t("review.count.overdue")}</span>
            <strong>{summary.overdue}</strong>
          </div>
          <div className="dm-notify-hero-pill">{t("review.hero.pill")}</div>
        </div>
      </div>

      <Card className="dm-space-top">
        <div className="dm-toolbar">
          <input
            className="dm-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("common.search")}
          />
        </div>
        <div className="dm-notify-filters">
          <button type="button" className={`dm-filter-chip ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
            {t("review.filter.all")}
          </button>
          <button type="button" className={`dm-filter-chip ${filter === "high" ? "active" : ""}`} onClick={() => setFilter("high")}>
            {t("review.filter.high")}
          </button>
          <button type="button" className={`dm-filter-chip ${filter === "overdue" ? "active" : ""}`} onClick={() => setFilter("overdue")}>
            {t("review.filter.overdue")}
          </button>
          <button type="button" className={`dm-filter-chip ${filter === "risky" ? "active" : ""}`} onClick={() => setFilter("risky")}>
            {t("review.filter.risky")}
          </button>
          <button type="button" className={`dm-filter-chip ${filter === "unassigned" ? "active" : ""}`} onClick={() => setFilter("unassigned")}>
            {t("review.filter.unassigned")}
          </button>
        </div>

        {loading ? <div className="dm-muted">{t("common.loading")}</div> : null}
        {error ? <div className="dm-error">{error}</div> : null}

        {!loading && !error && visibleItems.length === 0 ? (
          <EmptyState title={t("review.empty.title")} description={t("review.empty.subtitle")} />
        ) : null}

        {!loading && !error && visibleItems.length > 0 ? (
          <div className="dm-notify-list">
            {visibleItems.map((item) => (
              <div key={item.usage_id} className="dm-notify-item">
                <div className="dm-notify-item-main">
                  <div className="dm-notify-item-head">
                    <span className={`dm-notify-kind ${item.urgency === "HIGH" ? "dm-notify-kind-invite" : ""}`}>
                      {item.priority_code}
                    </span>
                    <StatusBadge status={item.urgency} />
                  </div>
                  <div className="dm-notify-item-title">{item.decision_title}</div>
                  <div className="dm-notify-item-message">
                    {item.context_title} · {item.category} · {t("review.owner")} {item.owner_name || t("review.unassigned")}
                  </div>
                  <div className="dm-muted">{item.recommended_action}</div>
                  <div className="dm-space-top-sm">
                    {item.reasons.map((reason) => (
                      <div key={`${item.usage_id}-${reason}`} className="dm-muted">
                        - {reason}
                      </div>
                    ))}
                  </div>
                  <div className="dm-notify-item-meta">
                    {item.due_at ? `${t("review.due")} ${item.due_at}` : t("review.no_due")}
                    {item.outcome_review_date ? ` · ${t("review.outcome_review")} ${item.outcome_review_date}` : ""}
                    {item.avg_score !== null ? ` · ${t("review.avg")} ${item.avg_score.toFixed(1)}/10` : ""}
                  </div>
                  {item.expected_outcome_metric || item.expected_outcome_target ? (
                    <div className="dm-muted dm-space-top-sm">
                      {t("review.outcome_plan")} {item.expected_outcome_metric || t("common.na")}
                      {item.expected_outcome_target ? ` -> ${item.expected_outcome_target}` : ""}
                    </div>
                  ) : null}
                  <div className="dm-space-top dm-grid dm-grid-2">
                    <label className="dm-field">
                      <span>{t("review.owner")}</span>
                      <select
                        className="dm-input"
                        value={slaDrafts[item.usage_id]?.owner ?? ""}
                        disabled={!canManage || slaDrafts[item.usage_id]?.saving}
                        onChange={(event) =>
                          setSlaDrafts((prev) => ({
                            ...prev,
                            [item.usage_id]: {
                              ...prev[item.usage_id],
                              owner: event.target.value ? Number(event.target.value) : null,
                            },
                          }))
                        }
                      >
                        <option value="">{t("review.unassigned")}</option>
                        {members.map((member) => (
                          <option key={member.user_id} value={member.user_id}>
                            {member.email}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="dm-field">
                      <span>{t("review.due")}</span>
                      <input
                        className="dm-input"
                        type="date"
                        value={slaDrafts[item.usage_id]?.due_at ?? ""}
                        disabled={!canManage || slaDrafts[item.usage_id]?.saving}
                        onChange={(event) =>
                          setSlaDrafts((prev) => ({
                            ...prev,
                            [item.usage_id]: {
                              ...prev[item.usage_id],
                              due_at: event.target.value || null,
                            },
                          }))
                        }
                      />
                    </label>
                  </div>
                  <div className="dm-space-top dm-grid dm-grid-2">
                    <button
                      type="button"
                      className="dm-secondary-button"
                      disabled={!canManage || slaDrafts[item.usage_id]?.saving}
                      data-loading={slaDrafts[item.usage_id]?.saving ? "true" : "false"}
                      onClick={async () => {
                        const teamId = localStorage.getItem("active_team_id");
                        if (!teamId) return;
                        const draft = slaDrafts[item.usage_id] || { owner: item.owner_id, due_at: item.due_at };
                        setError(null);
                        setSlaDrafts((prev) => ({
                          ...prev,
                          [item.usage_id]: { ...draft, saving: true },
                        }));
                        try {
                          await updateDecisionSla(item.usage_id, {
                            owner: draft.owner ?? null,
                            due_at: draft.due_at ?? null,
                          });
                          await refreshInbox(teamId);
                        } catch (err) {
                          const raw = (err as Error).message || t("review.error.sla");
                          setError(translateBackendMessage(raw, t));
                        } finally {
                          setSlaDrafts((prev) => ({
                            ...prev,
                            [item.usage_id]: {
                              ...(prev[item.usage_id] || draft),
                              saving: false,
                            },
                          }));
                        }
                      }}
                    >
                      {slaDrafts[item.usage_id]?.saving ? t("review.saving") : t("review.save_sla")}
                    </button>
                    <div />
                  </div>
                  <div className="dm-space-top">
                    <div className="dm-muted">{t("review.evaluate.title")}</div>
                    <div className="dm-grid dm-grid-2 dm-space-top-sm">
                      <input
                        className="dm-input"
                        inputMode="numeric"
                        placeholder={t("review.evaluate.placeholder")}
                        value={scoreDrafts[item.usage_id] ?? ""}
                        disabled={!canManage || item.status === "DRAFT" || savingScoreId === item.usage_id}
                        onChange={(event) =>
                          setScoreDrafts((prev) => ({
                            ...prev,
                            [item.usage_id]: event.target.value,
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="dm-primary-button"
                        disabled={!canManage || item.status === "DRAFT" || savingScoreId === item.usage_id}
                        data-loading={savingScoreId === item.usage_id ? "true" : "false"}
                        onClick={async () => {
                          const teamId = localStorage.getItem("active_team_id");
                          if (!teamId) return;
                          const rawValue = scoreDrafts[item.usage_id] ?? "";
                          const score = Number(rawValue);
                          if (!Number.isInteger(score) || score < 1 || score > evaluationScaleMax) {
                            setError(t("review.evaluate.invalid"));
                            return;
                          }
                          setError(null);
                          setSavingScoreId(item.usage_id);
                          try {
                            await updateDecisionScore(item.usage_id, score);
                            setScoreDrafts((prev) => {
                              const next = { ...prev };
                              delete next[item.usage_id];
                              return next;
                            });
                            await refreshInbox(teamId);
                          } catch (err) {
                            const raw = (err as Error).message || t("review.evaluate.error");
                            setError(translateBackendMessage(raw, t));
                          } finally {
                            setSavingScoreId(null);
                          }
                        }}
                      >
                        {savingScoreId === item.usage_id ? t("review.saving") : t("review.evaluate.action")}
                      </button>
                    </div>
                    {item.status === "DRAFT" ? (
                      <div className="dm-muted dm-space-top-sm">{t("review.evaluate.draft")}</div>
                    ) : null}
                  </div>
                </div>
                <div className="dm-notify-item-actions">
                  <div className="dm-muted">{t("review.action_hint")}</div>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    </section>
  );
}
