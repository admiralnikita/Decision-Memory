import React, { useEffect, useState } from "react";
import { Card } from "../../components/Card";
import { SectionHeader } from "../../components/SectionHeader";
import { StatusBadge } from "../../components/StatusBadge";
import { getDecisionHistoryDetail, listTeamMembers, updateDecisionSla } from "../api/endpoints";
import { translateBackendMessage, useI18n } from "../i18n";

type Detail = {
  record: {
    id: number;
    title: string;
    category: string;
    impact_metric: string;
    confidence: string;
    avg_efficiency_score: number | null;
    reuse_count: number;
    risk_status: "RISKY" | "OK";
    warning_message: string | null;
  };
  usages: {
    id: number;
    status: string;
    efficiency_score: number | null;
    initiated_at: string;
    target_event_title: string;
    owner_id?: number | null;
    owner_name?: string | null;
    due_at?: string | null;
    expected_outcome_metric?: string;
    expected_outcome_target?: string;
    expected_outcome_confidence?: "LOW" | "MEDIUM" | "HIGH";
    outcome_review_date?: string | null;
    outcome_status?: "PENDING" | "SUCCESS" | "PARTIAL" | "FAILED";
    actual_outcome_summary?: string;
    lessons_learned?: string;
  }[];
};

export function DecisionHistoryDetail() {
  const { t } = useI18n();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [members, setMembers] = useState<Array<{ user_id: number; email: string; status: string; last_seen: string | null }>>([]);
  const [slaEdits, setSlaEdits] = useState<Record<number, { owner?: number | null; due_at?: string | null; saving?: boolean }>>({});

  useEffect(() => {
    const id = Number(window.location.pathname.split("/").pop());
    if (!id) {
      setError(t("history.detail.error"));
      setLoading(false);
      return;
    }
    const teamId = localStorage.getItem("active_team_id");
    if (teamId) {
      listTeamMembers(teamId)
        .then((data) => setMembers(data?.results || []))
        .catch(() => undefined);
    }
    getDecisionHistoryDetail(id)
      .then((data) => {
        setDetail(data);
        setError(null);
        const next: Record<number, { owner?: number | null; due_at?: string | null }> = {};
        data.usages.forEach((usage) => {
          next[usage.id] = {
            owner: usage.owner_id ?? null,
            due_at: usage.due_at ?? null,
          };
        });
        setSlaEdits(next);
      })
      .catch((err) => {
        const raw = (err as Error).message || t("history.detail.error");
        setError(translateBackendMessage(raw, t));
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="dm-muted">{t("history.detail.loading")}</div>;
  }
  if (error || !detail) {
    return <div className="dm-error">{error || t("history.detail.error")}</div>;
  }

  const record = detail.record;
  const today = new Date();

  return (
    <section className="dm-section">
      <SectionHeader title={record.title} subtitle={t("history.detail.subtitle")} />
      <Card>
        <div className="dm-table-summary">
          <div className="dm-summary-chip">{record.category}</div>
          <div className="dm-summary-chip">{record.confidence}</div>
          <div className="dm-summary-chip">
            {t("history.detail.reuse").replace("{count}", String(record.reuse_count))}
          </div>
        </div>
        <div className="dm-space-top">
          <div className="dm-muted">{t("history.detail.impact")}</div>
          <div>{record.impact_metric}</div>
        </div>
        <div className="dm-space-top">
          <StatusBadge status={record.risk_status} />
          {record.warning_message ? <div className="dm-muted">{record.warning_message}</div> : null}
        </div>
      </Card>
      <Card className="dm-space-top">
        <div className="dm-card-title">{t("history.detail.usage_title")}</div>
        <div className="dm-muted">{t("history.detail.usage_subtitle")}</div>
        <div className="dm-table dm-space-top">
          <div className="dm-table-header">
            {[
              t("history.detail.usage.context"),
              t("history.detail.usage.status"),
              t("history.detail.usage.score"),
              t("history.detail.usage.owner"),
              t("history.detail.usage.due"),
              t("history.detail.usage.action"),
            ].map(
              (col) => (
                <div key={col} className="dm-table-cell dm-table-head">
                  {col}
                </div>
              )
            )}
          </div>
          {detail.usages.map((usage) => {
            const edit = slaEdits[usage.id] || {};
            const overdue =
              !!edit.due_at && new Date(edit.due_at) < today && usage.status !== "EVALUATED";
            return (
              <div key={usage.id} className="dm-table-row">
                <div className="dm-table-cell">{usage.target_event_title}</div>
                <div className="dm-table-cell">{usage.status}</div>
                <div className="dm-table-cell">
                  {usage.efficiency_score !== null ? `${usage.efficiency_score}/10` : t("common.na")}
                  <div className="dm-muted">
                    {t("history.detail.outcome.status")} {usage.outcome_status || "PENDING"}
                  </div>
                </div>
                <div className="dm-table-cell">
                  <select
                    className="dm-input dm-input-inline"
                    value={edit.owner ?? ""}
                    onChange={(event) =>
                      setSlaEdits((prev) => ({
                        ...prev,
                        [usage.id]: { ...edit, owner: event.target.value ? Number(event.target.value) : null },
                      }))
                    }
                  >
                    <option value="">{t("history.detail.usage.owner_placeholder")}</option>
                    {members.map((member, index) => (
                      <option key={`${member.email}-${index}`} value={member.user_id}>
                        {member.email}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="dm-table-cell">
                  <input
                    className="dm-input dm-input-inline"
                    type="date"
                    value={edit.due_at ?? ""}
                    onChange={(event) =>
                      setSlaEdits((prev) => ({
                        ...prev,
                        [usage.id]: { ...edit, due_at: event.target.value || null },
                      }))
                    }
                  />
                  {overdue ? <div className="dm-overdue">{t("history.detail.usage.overdue")}</div> : null}
                  {usage.outcome_review_date ? (
                    <div className="dm-muted">
                      {t("history.detail.outcome.review_date")} {usage.outcome_review_date}
                    </div>
                  ) : null}
                </div>
                <div className="dm-table-cell">
                  {(usage.expected_outcome_metric || usage.expected_outcome_target) ? (
                    <div className="dm-muted">
                      {t("history.detail.outcome.plan")} {usage.expected_outcome_metric || t("common.na")}
                      {usage.expected_outcome_target ? ` -> ${usage.expected_outcome_target}` : ""}
                    </div>
                  ) : null}
                  {usage.actual_outcome_summary ? (
                    <div className="dm-muted">{usage.actual_outcome_summary}</div>
                  ) : null}
                  <button
                    className="dm-secondary-button"
                    type="button"
                    disabled={edit.saving}
                    data-loading={edit.saving ? "true" : "false"}
                    onClick={async () => {
                      setSlaEdits((prev) => ({
                        ...prev,
                        [usage.id]: { ...edit, saving: true },
                      }));
                      try {
                        await updateDecisionSla(usage.id, {
                          owner: edit.owner ?? null,
                          due_at: edit.due_at ?? null,
                        });
                      } finally {
                        setSlaEdits((prev) => ({
                          ...prev,
                          [usage.id]: { ...edit, saving: false },
                        }));
                      }
                    }}
                  >
                    {edit.saving ? t("history.detail.usage.saving") : t("history.detail.usage.save")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </section>
  );
}
