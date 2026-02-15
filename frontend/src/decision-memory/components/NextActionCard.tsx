import React from "react";
import "../../decision-memory.css";
import { useAuth } from "../auth/useAuth";
import { useI18n } from "../i18n";

type StatusCounts = {
  DRAFT?: number;
  APPLIED?: number;
  EVALUATED?: number;
};

type NextActionCardProps = {
  contextCount: number;
  statusCounts: StatusCounts;
  onAction?: () => void;
};

function getNextAction(
  contextCount: number,
  statusCounts: StatusCounts,
  t: (key: string) => string
) {
  if (contextCount === 0) {
    return {
      title: t("next.title.create"),
      description: t("next.desc.create"),
      actionLabel: t("next.action.create"),
      actionKey: "CREATE",
    };
  }
  if ((statusCounts.DRAFT ?? 0) > 0) {
    return {
      title: t("next.title.draft"),
      description: t("next.desc.draft"),
      actionLabel: t("next.action.draft"),
      actionKey: "DRAFT",
    };
  }
  if ((statusCounts.APPLIED ?? 0) > 0) {
    const count = statusCounts.APPLIED ?? 0;
    return {
      title: t("next.title.applied"),
      description: t("next.desc.applied"),
      actionLabel:
        count > 0
          ? t("next.action.applied.count").replace("{count}", String(count))
          : t("next.action.applied"),
      actionKey: "APPLIED",
    };
  }
  return {
    title: t("next.title.done"),
    description: t("next.desc.done"),
    actionLabel: t("next.action.history"),
    actionKey: "DASHBOARD",
  };
}

export function NextActionCard({ contextCount, statusCounts, onAction }: NextActionCardProps) {
  const { isReadOnly } = useAuth();
  const { t } = useI18n();
  const action = getNextAction(contextCount, statusCounts, t);

  return (
    <div className="dm-card dm-next-action-card dm-glow">
      <div className="dm-card-title">{t("next.title")}</div>
      <div className="dm-next-action-title">{action.title}</div>
      <div className="dm-muted">{action.description}</div>
      <div className="dm-muted">{t("next.why")}</div>
      {isReadOnly ? (
        <div className="dm-muted">{t("next.readonly")}</div>
      ) : (
        <button
          className="dm-primary-button dm-next-action-button dm-badge-action-premium"
          type="button"
          onClick={() => {
            if (action.actionKey === "DRAFT") {
              window.location.href = "/decision-memory/history?status=DRAFT";
              return;
            }
            if (action.actionKey === "APPLIED") {
              window.location.href = "/decision-memory/history?status=APPLIED";
              return;
            }
            if (action.actionKey === "CREATE") {
              window.location.href = "/decision-memory/context/new";
              return;
            }
            if (onAction) {
              onAction();
              return;
            }
            window.location.href = "/decision-memory/history";
          }}
        >
          {action.actionLabel}
        </button>
      )}
    </div>
  );
}
