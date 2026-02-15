import React from "react";

type EmptyStateProps = {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="dm-empty">
      <div className="dm-empty-title">{title}</div>
      <div className="dm-empty-description">{description}</div>
      {actionLabel ? (
        <button type="button" className="dm-empty-action" onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
