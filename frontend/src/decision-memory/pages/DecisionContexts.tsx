import React, { useEffect, useState } from "react";
import { listContexts } from "../api/endpoints";
import { useI18n } from "../i18n";

type ContextItem = {
  id: number;
  title: string;
  description?: string | null;
  date?: string | null;
  is_completed?: boolean;
};

export function DecisionContexts() {
  const { t } = useI18n();
  const [items, setItems] = useState<ContextItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError(null);
    listContexts()
      .then((data: any) => {
        if (!mounted) return;
        const results = Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : [];
        setItems(results);
      })
      .catch((err: any) => {
        if (!mounted) return;
        setError(err?.message || t("common.error"));
      })
      .finally(() => {
        if (!mounted) return;
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [t]);

  return (
    <div className="dm-card">
      <div className="dm-card-row">
        <div>
          <div className="dm-card-title">{t("contexts.title")}</div>
          <div className="dm-muted">{t("contexts.subtitle")}</div>
          <div className="dm-muted">{t("contexts.subtitle.note")}</div>
        </div>
        <button
          type="button"
          className="dm-primary-button"
          onClick={() => {
            window.location.href = "/decision-memory/context/new";
          }}
        >
          {t("contexts.create")}
        </button>
      </div>

      {loading ? <div className="dm-muted dm-space-top">{t("common.loading")}</div> : null}
      {error ? <div className="dm-error dm-space-top">{error}</div> : null}

      {!loading && !error && items.length === 0 ? (
        <div className="dm-empty dm-space-top">
          <div className="dm-card-title">{t("contexts.empty.title")}</div>
          <div className="dm-muted">{t("contexts.empty.desc")}</div>
        </div>
      ) : null}

      {!loading && !error && items.length > 0 ? (
        <div className="dm-table dm-contexts-table dm-space-top">
          <div className="dm-table-header">
            {[t("contexts.table.title"), t("contexts.table.status"), t("contexts.table.date"), "Actions"].map((col) => (
              <div key={col} className="dm-table-cell">
                {col}
              </div>
            ))}
          </div>
          {items.map((item) => {
            const status = item.is_completed ? t("contexts.status.completed") : t("contexts.status.planning");
            return (
              <div
                key={item.id}
                className="dm-table-row dm-table-row-link"
                role="button"
                tabIndex={0}
                onClick={() => {
                  window.location.href = `/decision-memory/context/${item.id}`;
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    window.location.href = `/decision-memory/context/${item.id}`;
                  }
                }}
              >
                <div className="dm-table-cell">{item.title}</div>
                <div className="dm-table-cell">{status}</div>
                <div className="dm-table-cell">{item.date || "—"}</div>
                <div className="dm-table-cell">
                  <button
                    type="button"
                    className="dm-table-inline-action"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      window.location.href = `/decision-memory/context/${item.id}/edit`;
                    }}
                  >
                    Edit
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
