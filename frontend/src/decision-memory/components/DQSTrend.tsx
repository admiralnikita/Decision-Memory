import React, { useMemo, useState } from "react";
import "../../decision-memory.css";
import { useI18n } from "../i18n";

type SnapshotItem = {
  period_start: string;
  period_end: string;
  level: "STRONG" | "MODERATE" | "NEEDS_ATTENTION" | "INSUFFICIENT_DATA";
};

type DQSTrendProps = {
  items: SnapshotItem[];
  loading?: boolean;
  fromDate?: string;
  toDate?: string;
  onRangeChange?: (from: string, to: string) => void;
  showRangeControls?: boolean;
};

function labelForLevel(level: SnapshotItem["level"]) {
  if (level === "STRONG") return "S";
  if (level === "MODERATE") return "M";
  if (level === "NEEDS_ATTENTION") return "N";
  return "?";
}

function classForLevel(level: SnapshotItem["level"]) {
  if (level === "STRONG") return "dm-badge-ok";
  if (level === "NEEDS_ATTENTION") return "dm-badge-risky";
  if (level === "INSUFFICIENT_DATA") return "dm-badge-unknown";
  return "dm-badge-neutral";
}

function heightForLevel(level: SnapshotItem["level"]) {
  if (level === "STRONG") return "80%";
  if (level === "MODERATE") return "60%";
  if (level === "NEEDS_ATTENTION") return "40%";
  return "25%";
}

function colorClassForLevel(level: SnapshotItem["level"]) {
  if (level === "STRONG") return "dm-dqs-mini-strong";
  if (level === "MODERATE") return "dm-dqs-mini-moderate";
  if (level === "NEEDS_ATTENTION") return "dm-dqs-mini-risky";
  return "dm-dqs-mini-unknown";
}

export function DQSTrend({
  items,
  loading,
  fromDate = "",
  toDate = "",
  onRangeChange,
  showRangeControls = true
}: DQSTrendProps) {
  const { t } = useI18n();
  const trimmed = (items || []).slice(-8);

  return (
    <div className="dm-card dm-dqs-trend-card">
      <div className="dm-card-title">{t("trend.title")}</div>
      {showRangeControls ? (
        <div className="dm-dqs-range">
          <span className="dm-dqs-range-title">{t("trend.range")}</span>
          <div className="dm-dqs-range-controls">
            <label className="dm-dqs-range-field">
              <span className="dm-dqs-range-label">{t("trend.start")}</span>
              <input
                type="date"
                value={fromDate}
                onChange={(event) => onRangeChange?.(event.target.value, toDate)}
              />
            </label>
            <span className="dm-dqs-range-sep">→</span>
            <label className="dm-dqs-range-field">
              <span className="dm-dqs-range-label">{t("trend.end")}</span>
              <input
                type="date"
                value={toDate}
                onChange={(event) => onRangeChange?.(fromDate, event.target.value)}
              />
            </label>
            <button
              type="button"
              className="dm-secondary-button dm-dqs-clear"
              onClick={() => onRangeChange?.("", "")}
              disabled={!fromDate && !toDate}
            >
              {t("trend.clear")}
            </button>
          </div>
        </div>
      ) : null}
      <div className="dm-dqs-mini-chart">
        {loading
          ? Array.from({ length: 8 }).map((_, index) => (
              <span key={index} className="dm-dqs-mini-bar dm-dqs-mini-bar-placeholder" />
            ))
          : trimmed.map((item, index) => (
              <span
                key={`${item.period_start}-${index}`}
                className={`dm-dqs-mini-bar ${colorClassForLevel(item.level)}`}
                style={{ height: heightForLevel(item.level) }}
                title={`${item.period_start} → ${item.period_end}: ${item.level}`}
              />
            ))}
      </div>
      <div className="dm-dqs-mini-axis">
        {trimmed.map((item, index) => (
          <span key={`axis-${index}`} className="dm-dqs-mini-tick">
            {item.period_start ? item.period_start.slice(5) : ""}
          </span>
        ))}
      </div>
      <div className="dm-dqs-trend">
        {loading
          ? Array.from({ length: 8 }).map((_, index) => (
              <span key={index} className="dm-dqs-dot dm-dqs-dot-placeholder" />
            ))
          : trimmed.map((item, index) => (
              <span
                key={`${item.period_start}-${index}`}
                className={`dm-badge dm-dqs-dot ${classForLevel(item.level)}`}
                title={item.level}
              >
                {labelForLevel(item.level)}
              </span>
            ))}
      </div>
      <div className="dm-muted">
        {t("trend.helper")}
      </div>
      <div className="dm-muted">{t("trend.caption")}</div>
    </div>
  );
}
