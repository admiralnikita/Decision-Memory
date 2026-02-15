import React from "react";
import { useI18n } from "../decision-memory/i18n";

type StatusBadgeProps = {
  status: string;
};

export function StatusBadge({ status }: StatusBadgeProps) {
  const { t } = useI18n();
  const normalized = status.toUpperCase();
  const className = `dm-badge dm-badge-${normalized.toLowerCase()}`;
  const labelKey = {
    DRAFT: "status.draft",
    APPLIED: "status.applied",
    EVALUATED: "status.evaluated",
    RECOMMENDED: "status.recommended",
    NEUTRAL: "status.neutral",
    RISKY: "status.risky",
    PLANNING: "status.planning",
    COMPLETED: "status.completed",
    OK: "status.ok"
  } as Record<string, string>;
  const label = labelKey[normalized] ? t(labelKey[normalized]) : normalized;
  return <span className={className}>{label}</span>;
}
