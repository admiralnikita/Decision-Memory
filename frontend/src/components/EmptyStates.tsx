import React from "react";
import { EmptyState } from "./EmptyState";
import { useI18n } from "../decision-memory/i18n";

type EmptyStateActionProps = {
  onAction?: () => void;
};

export function NoDecisionsEmpty({ onAction }: EmptyStateActionProps) {
  const { t } = useI18n();
  return (
    <EmptyState
      title={t("empty.decisions.title")}
      description={t("empty.decisions.desc")}
      actionLabel={t("empty.decisions.action")}
      onAction={onAction}
    />
  );
}

export function NoWarningsEmpty({ onAction }: EmptyStateActionProps) {
  const { t } = useI18n();
  return (
    <EmptyState
      title={t("empty.warnings.title")}
      description={t("empty.warnings.desc")}
      actionLabel={t("empty.warnings.action")}
      onAction={onAction}
    />
  );
}

export function NoHistoryEmpty({ onAction }: EmptyStateActionProps) {
  const { t } = useI18n();
  return (
    <EmptyState
      title={t("empty.history.title")}
      description={t("empty.history.desc")}
      actionLabel={t("empty.history.action")}
      onAction={onAction}
    />
  );
}
